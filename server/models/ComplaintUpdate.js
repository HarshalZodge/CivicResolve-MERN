const mongoose = require('mongoose');
const { getNextSequence } = require('./Counter');
const { COMPLAINT_STATUSES } = require('./Complaint');

const ACTOR_ROLES = ['citizen', 'staff', 'system', 'admin'];

const complaintUpdateSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    complaint_id: {
      type: Number,
      required: true,
      index: true,
    },
    complaint_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      required: true,
      index: true,
      select: false,
    },
    actor_name: {
      type: String,
      required: true,
      trim: true,
    },
    actor_role: {
      type: String,
      enum: {
        values: ACTOR_ROLES,
        message: 'Invalid actor role',
      },
      required: true,
    },
    old_status: {
      type: String,
      enum: [...COMPLAINT_STATUSES, null],
      default: null,
    },
    new_status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      required: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    image_url: {
      type: String,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
  },
  {
    versionKey: false,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret._id;
        delete ret.complaint_ref;
        delete ret.complaint_id;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret) => {
        delete ret._id;
        delete ret.complaint_ref;
        return ret;
      },
    },
  }
);

complaintUpdateSchema.index({ complaint_id: 1, timestamp: 1 });

complaintUpdateSchema.pre('validate', async function assignNumericId() {
  if (this.isNew && (this.id === undefined || this.id === null)) {
    this.id = await getNextSequence('complaint_update');
  }
});

const ComplaintUpdate =
  mongoose.models.ComplaintUpdate ||
  mongoose.model('ComplaintUpdate', complaintUpdateSchema, 'complaint_updates');

module.exports = ComplaintUpdate;
module.exports.ACTOR_ROLES = ACTOR_ROLES;
