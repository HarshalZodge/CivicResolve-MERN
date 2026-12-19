const cron = require('node-cron');
const { Complaint, ComplaintUpdate } = require('../models');
const { geminiService } = require('./geminiService');
const { sanitizeText } = require('../utils/sanitize');
const { withTransaction } = require('../utils/transaction');

let slaTask = null;

/**
 * Atomically transitions overdue open complaints to 'escalated' using conditional
 * updates so concurrent escalation sweeps or simultaneous resolutions never clash.
 */
async function checkAndEscalateOverdueComplaints(now = new Date()) {
  try {
    const candidates = await Complaint.find({
      status: { $in: ['new', 'assigned', 'in_progress'] },
      sla_deadline: { $lt: now },
    });

    if (candidates.length === 0) {
      return { escalatedCount: 0, skippedCount: 0 };
    }

    let escalatedCount = 0;
    let skippedCount = 0;

    for (const candidate of candidates) {
      const oldStatus = candidate.status;
      const diffDays = Math.floor(
        (now.getTime() - candidate.sla_deadline.getTime()) / (24 * 3600 * 1000)
      );
      const daysOverdue = Math.max(1, diffDays);

      // Draft memo BEFORE atomic transition so status isn't locked during AI latency
      const escalationMemo = await geminiService.draftEscalationNote(
        candidate.title,
        candidate.category,
        candidate.ward,
        daysOverdue
      );

      let transitioned = false;

      await withTransaction(async (session) => {
        const updateOpts = { returnDocument: 'after' };
        if (session) updateOpts.session = session;

        // Atomic conditional guard: only escalate if still in the exact open status and past SLA
        const updated = await Complaint.findOneAndUpdate(
          {
            _id: candidate._id,
            status: oldStatus,
            sla_deadline: { $lt: now },
          },
          {
            $set: {
              status: 'escalated',
              updated_at: now,
            },
          },
          updateOpts
        );

        if (!updated) {
          return;
        }

        try {
          const auditDoc = {
            complaint_id: updated.id,
            complaint_ref: updated._id,
            actor_name: 'SLA Escalation Engine',
            actor_role: 'system',
            old_status: oldStatus,
            new_status: 'escalated',
            message: `[AUTOMATED ESCALATION]: SLA Deadline breached by ${daysOverdue} day(s). ${escalationMemo}`,
            timestamp: now,
          };

          if (session) {
            await ComplaintUpdate.create([auditDoc], { session });
          } else {
            await ComplaintUpdate.create(auditDoc);
          }
          transitioned = true;
        } catch (auditErr) {
          // Standalone compensation if audit write failed outside a transaction
          if (!session) {
            await Complaint.updateOne(
              { _id: candidate._id, status: 'escalated' },
              { $set: { status: oldStatus } }
            );
          }
          throw auditErr;
        }
      });

      if (transitioned) {
        escalatedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    return { escalatedCount, skippedCount };
  } catch (err) {
    console.error(`Error in SLA escalation job: ${sanitizeText(err.message)}`);
    return { escalatedCount: 0, skippedCount: 0, error: sanitizeText(err.message) };
  }
}

function startSlaScheduler() {
  if (slaTask) {
    return slaTask;
  }

  slaTask = cron.schedule('*/5 * * * *', () => {
    checkAndEscalateOverdueComplaints().catch((err) => {
      console.error(`Scheduled SLA escalation failed: ${sanitizeText(err.message)}`);
    });
  });

  console.log('SLA monitoring scheduler started (5-minute interval).');
  return slaTask;
}

function stopSlaScheduler() {
  if (slaTask) {
    slaTask.stop();
    if (typeof slaTask.destroy === 'function') {
      slaTask.destroy();
    }
    slaTask = null;
    console.log('SLA monitoring scheduler stopped.');
  }
}

module.exports = {
  checkAndEscalateOverdueComplaints,
  startSlaScheduler,
  stopSlaScheduler,
};
