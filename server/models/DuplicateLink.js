const mongoose = require('mongoose');
const { getNextSequence } = require('./Counter');

const DUPLICATE_LINK_TYPES = ['duplicate_complaint', 'co_report'];

const duplicateLinkSchema = new mongoose.Schema(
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
    linked_complaint_id: {
      type: Number,
      default: null,
      index: true,
    },
    link_type: {
      type: String,
      enum: DUPLICATE_LINK_TYPES,
      default: 'duplicate_complaint',
      required: true,
    },
    reporter_key: {
      type: String,
      default: null,
      index: true,
      select: false,
    },
    complaint_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
      select: false,
    },
    linked_complaint_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
      select: false,
    },
    similarity_score: {
      type: Number,
      required: true,
      min: 0,
      max: 1,
    },
    created_at: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    versionKey: false,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret._id;
        delete ret.complaint_ref;
        delete ret.linked_complaint_ref;
        delete ret.reporter_key;
        return ret;
      },
    },
  }
);

duplicateLinkSchema.pre('validate', async function validateLinkAndAssignId() {
  if (
    this.linked_complaint_id !== null &&
    this.linked_complaint_id !== undefined &&
    this.complaint_id === this.linked_complaint_id
  ) {
    this.invalidate(
      'linked_complaint_id',
      'DuplicateLink cannot reference the same complaint (self-reference prohibited)'
    );
  }

  if (this.link_type === 'duplicate_complaint' && (this.linked_complaint_id === null || this.linked_complaint_id === undefined)) {
    this.invalidate(
      'linked_complaint_id',
      'linked_complaint_id is required for duplicate_complaint links'
    );
  }

  if (this.isNew && (this.id === undefined || this.id === null)) {
    this.id = await getNextSequence('duplicate_link');
  }
});

duplicateLinkSchema.index({ complaint_id: 1, linked_complaint_id: 1 });
duplicateLinkSchema.index(
  { complaint_id: 1, reporter_key: 1 },
  {
    unique: true,
    partialFilterExpression: { reporter_key: { $type: 'string' } },
  }
);

const DuplicateLink =
  mongoose.models.DuplicateLink ||
  mongoose.model('DuplicateLink', duplicateLinkSchema, 'duplicate_links');

module.exports = DuplicateLink;
module.exports.DUPLICATE_LINK_TYPES = DUPLICATE_LINK_TYPES;
