const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    versionKey: false,
  }
);

const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

/**
 * Atomically increments and returns the next numeric sequence ID for a model.
 */
async function getNextSequence(name) {
  const doc = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );
  return doc.seq;
}

/**
 * Ensures the named sequence counter is at least `minSeq` to avoid collisions
 * when records with explicit numeric IDs are inserted.
 */
async function syncCounterMinimum(name, minSeq) {
  if (!Number.isInteger(minSeq) || minSeq < 0) return;
  await Counter.findByIdAndUpdate(
    name,
    { $max: { seq: minSeq } },
    { upsert: true, setDefaultsOnInsert: true }
  );
}

module.exports = {
  Counter,
  getNextSequence,
  syncCounterMinimum,
};
