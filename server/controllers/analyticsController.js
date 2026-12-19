const { Complaint, Department } = require('../models');

function toCountMap(groupArray) {
  const result = {};
  for (const item of groupArray || []) {
    if (item && item._id !== null && item._id !== undefined) {
      result[String(item._id)] = item.count;
    }
  }
  return result;
}

async function getAnalyticsSummary(_req, res, next) {
  try {
    const [aggResult] = await Complaint.aggregate([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total_complaints: { $sum: 1 },
                resolved_count: {
                  $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] },
                },
                in_progress_count: {
                  $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] },
                },
                escalated_count: {
                  $sum: { $cond: [{ $eq: ['$status', 'escalated'] }, 1, 0] },
                },
                new_count: {
                  $sum: { $cond: [{ $eq: ['$status', 'new'] }, 1, 0] },
                },
                breached_count: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$status', 'escalated'] },
                          {
                            $and: [
                              { $eq: ['$status', 'resolved'] },
                              { $gt: ['$updated_at', '$sla_deadline'] },
                            ],
                          },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                resolved_duration_ms: {
                  $sum: {
                    $cond: [
                      { $eq: ['$status', 'resolved'] },
                      { $subtract: ['$updated_at', '$created_at'] },
                      0,
                    ],
                  },
                },
              },
            },
          ],
          by_category: [{ $group: { _id: '$category', count: { $sum: 1 } } }],
          by_ward: [{ $group: { _id: '$ward', count: { $sum: 1 } } }],
          by_department_id: [{ $group: { _id: '$department_id', count: { $sum: 1 } } }],
          by_status: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        },
      },
    ]);

    const totals = aggResult?.totals?.[0];
    if (!totals || totals.total_complaints === 0) {
      return res.status(200).json({
        total_complaints: 0,
        resolved_count: 0,
        in_progress_count: 0,
        escalated_count: 0,
        new_count: 0,
        sla_breach_rate: 0.0,
        avg_resolution_hours: 0.0,
        by_category: {},
        by_ward: {},
        by_department: {},
        by_status: {},
      });
    }

    const total = totals.total_complaints;
    const slaBreachRate = Number(((totals.breached_count / total) * 100.0).toFixed(1));

    const avgResolutionHours =
      totals.resolved_count > 0
        ? Number((totals.resolved_duration_ms / 3600000.0 / totals.resolved_count).toFixed(1))
        : 28.5;

    const departments = await Department.find({});
    const deptNames = new Map(departments.map((d) => [d.id, d.name]));

    const byDepartment = {};
    for (const item of aggResult.by_department_id || []) {
      const deptName = deptNames.get(item._id) || 'General Civic Services';
      byDepartment[deptName] = (byDepartment[deptName] || 0) + item.count;
    }

    return res.status(200).json({
      total_complaints: total,
      resolved_count: totals.resolved_count,
      in_progress_count: totals.in_progress_count,
      escalated_count: totals.escalated_count,
      new_count: totals.new_count,
      sla_breach_rate: slaBreachRate,
      avg_resolution_hours: avgResolutionHours,
      by_category: toCountMap(aggResult.by_category),
      by_ward: toCountMap(aggResult.by_ward),
      by_department: byDepartment,
      by_status: toCountMap(aggResult.by_status),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getAnalyticsSummary };
