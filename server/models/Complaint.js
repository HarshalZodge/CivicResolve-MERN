const mongoose = require('mongoose');
const { getNextSequence } = require('./Counter');

const COMPLAINT_CATEGORIES = [
  'pothole',
  'garbage',
  'water',
  'electricity',
  'sanitation',
  'streetlight',
  'other',
];

const COMPLAINT_STATUSES = ['new', 'assigned', 'in_progress', 'resolved', 'escalated'];

const COMPLAINT_PRIORITIES = ['low', 'medium', 'high', 'critical'];

const ALLOWED_STATUS_TRANSITIONS = Object.freeze({
  new: ['assigned', 'in_progress', 'resolved', 'escalated'],
  assigned: ['in_progress', 'resolved', 'escalated'],
  in_progress: ['assigned', 'resolved', 'escalated'],
  escalated: ['assigned', 'in_progress', 'resolved'],
  resolved: [], // Terminal state — preserves completed resolutions
});

function isValidStatusTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus];
  return Array.isArray(allowed) && allowed.includes(toStatus);
}

const complaintSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    tracking_id: {
      type: String,
      required: [true, 'Tracking ID is required'],
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    tracking_token_hash: {
      type: String,
      default: null,
      select: false,
    },
    user_id: {
      type: Number,
      default: null,
      index: true,
    },
    user_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      select: false,
    },
    title: {
      type: String,
      required: [true, 'Complaint title is required'],
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Complaint description is required'],
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: {
        values: COMPLAINT_CATEGORIES,
        message: 'Invalid complaint category',
      },
      index: true,
    },
    department_id: {
      type: Number,
      required: true,
      index: true,
    },
    department_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      select: false,
    },
    department_name: {
      type: String,
      default: null,
    },
    ward: {
      type: String,
      required: [true, 'Ward is required'],
      trim: true,
      index: true,
    },
    location_lat: {
      type: Number,
      default: null,
    },
    location_lng: {
      type: Number,
      default: null,
    },
    location_address: {
      type: String,
      default: null,
      trim: true,
    },
    image_url: {
      type: String,
      default: null,
    },
    resolution_image_url: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: COMPLAINT_STATUSES,
        message: 'Invalid complaint status',
      },
      default: 'new',
      required: true,
      index: true,
    },
    priority: {
      type: String,
      enum: {
        values: COMPLAINT_PRIORITIES,
        message: 'Invalid complaint priority',
      },
      default: 'medium',
      required: true,
      index: true,
    },
    report_count: {
      type: Number,
      default: 1,
      min: 1,
      required: true,
    },
    endorsed_by: {
      type: [String],
      default: [],
      select: false,
    },
    similarity_vector: {
      type: [Number],
      default: undefined,
      select: false,
    },
    embedding_model: {
      type: String,
      default: 'deterministic-hash-64',
      select: false,
    },
    embedding_version: {
      type: String,
      default: 'v1',
      select: false,
    },
    sla_deadline: {
      type: Date,
      required: true,
      index: true,
    },
    ai_justification: {
      type: String,
      default: null,
    },
    photo_analysis: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        delete ret._id;
        delete ret.user_ref;
        delete ret.department_ref;
        delete ret.similarity_vector;
        delete ret.embedding_model;
        delete ret.embedding_version;
        delete ret.tracking_token_hash;
        delete ret.endorsed_by;
        if (!Array.isArray(ret.updates)) {
          ret.updates = [];
        }
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform: (_doc, ret) => {
        delete ret._id;
        delete ret.user_ref;
        delete ret.department_ref;
        delete ret.tracking_token_hash;
        delete ret.endorsed_by;
        return ret;
      },
    },
  }
);

complaintSchema.virtual('updates', {
  ref: 'ComplaintUpdate',
  localField: 'id',
  foreignField: 'complaint_id',
  options: { sort: { timestamp: 1 } },
});

complaintSchema.index({ status: 1, category: 1 });
complaintSchema.index({ status: 1, sla_deadline: 1 });
complaintSchema.index({ department_id: 1, status: 1, priority: 1 });

complaintSchema.pre('validate', async function assignNumericId() {
  if (this.isNew && (this.id === undefined || this.id === null)) {
    this.id = await getNextSequence('complaint');
  }
});

const Complaint = mongoose.models.Complaint || mongoose.model('Complaint', complaintSchema);

module.exports = Complaint;
module.exports.COMPLAINT_CATEGORIES = COMPLAINT_CATEGORIES;
module.exports.COMPLAINT_STATUSES = COMPLAINT_STATUSES;
module.exports.COMPLAINT_PRIORITIES = COMPLAINT_PRIORITIES;
module.exports.ALLOWED_STATUS_TRANSITIONS = ALLOWED_STATUS_TRANSITIONS;
module.exports.isValidStatusTransition = isValidStatusTransition;
