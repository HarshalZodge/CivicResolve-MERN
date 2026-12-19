const mongoose = require('mongoose');
const { getNextSequence } = require('./Counter');

const USER_ROLES = ['citizen', 'staff', 'admin'];

const userSchema = new mongoose.Schema(
  {
    id: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [1, 'Name cannot be empty'],
      maxlength: [120, 'Name cannot exceed 120 characters'],
    },
    password_hash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },
    role: {
      type: String,
      enum: {
        values: USER_ROLES,
        message: 'Role must be citizen, staff, or admin',
      },
      default: 'citizen',
      required: true,
      index: true,
    },
    ward: {
      type: String,
      default: 'Ward 1',
      trim: true,
    },
    department_id: {
      type: Number,
      default: null,
      index: true,
    },
    department_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      select: false,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    versionKey: false,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret._id;
        delete ret.password_hash;
        delete ret.department_ref;
        delete ret.updated_at;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret) => {
        delete ret._id;
        delete ret.password_hash;
        delete ret.department_ref;
        return ret;
      },
    },
  }
);

userSchema.pre('validate', async function assignNumericId() {
  if (this.isNew && (this.id === undefined || this.id === null)) {
    this.id = await getNextSequence('user');
  }
});

const User = mongoose.models.User || mongoose.model('User', userSchema);

module.exports = User;
module.exports.USER_ROLES = USER_ROLES;
