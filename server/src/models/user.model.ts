
import { Schema, model } from 'mongoose';

const profileCardItemSchema = new Schema(
  {
    value: { type: String, required: true, trim: true },
    label: { type: String, trim: true, maxlength: 30 },
  },
  { _id: false }
);

const profileCardSharePrefsSchema = new Schema(
  {
    designation: { type: Boolean, default: true },
    company: { type: Boolean, default: true },
    phones: { type: Boolean, default: true },
    emails: { type: Boolean, default: true },
    websites: { type: Boolean, default: true },
    officeAddress: { type: Boolean, default: false },
    note: { type: Boolean, default: false },
  },
  { _id: false }
);

const profileCardSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    designation: { type: String, trim: true, maxlength: 100, default: '' },
    company: { type: String, trim: true, maxlength: 100, default: '' },
    phones: { type: [profileCardItemSchema], default: [] },
    emails: { type: [profileCardItemSchema], default: [] },
    websites: { type: [profileCardItemSchema], default: [] },
    officeAddress: { type: String, trim: true, maxlength: 200, default: '' },
    note: { type: String, trim: true, maxlength: 120, default: '' },
    accentColor: {
      type: String,
      enum: ['primary', 'primaryDeep', 'sunshine700', 'ink', 'success', 'info'],
      default: 'primary',
    },
    sharePrefs: { type: profileCardSharePrefsSchema, default: () => ({}) },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    profileCard: {
      type: profileCardSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

export const User = model('User', userSchema);