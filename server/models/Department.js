const mongoose = require('mongoose');
const { getNextSequence } = require('./Counter');

const departmentSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Department name is required'],
      unique: true,
      trim: true,
    },
    code: {
      type: String,
      required: [true, 'Department code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    contact_email: {
      type: String,
      required: [true, 'Department contact email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid department contact email'],
    },
    sla_hours_by_category: {
      type: Map,
      of: {
        type: Number,
        min: 1,
      },
      required: true,
      default: {},
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false,
    toJSON: {
      flattenMaps: true,
      transform: (_doc, ret) => {
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      flattenMaps: true,
      transform: (_doc, ret) => {
        delete ret._id;
        return ret;
      },
    },
  }
);

departmentSchema.pre('validate', async function assignNumericId() {
  if (this.isNew && (this.id === undefined || this.id === null)) {
    this.id = await getNextSequence('department');
  }
});

const Department = mongoose.models.Department || mongoose.model('Department', departmentSchema);

module.exports = Department;
