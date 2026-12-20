const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const UserSchema = new mongoose.Schema({
  clerkId: {
    type: String,
    unique: true,
    sparse: true,
  },
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: false,
    minlength: 6,
  },
  emailNotifications: {
    type: Boolean,
    default: true,
  },
  notificationPreferences: {
    claimReceived: { type: Boolean, default: true },
    claimDecision: { type: Boolean, default: true },
    handoverReminder: { type: Boolean, default: true },
    matchingItems: { type: Boolean, default: true },
  },
  resetPasswordTokenHash: {
    type: String,
    select: false,
  },
  resetPasswordExpiresAt: {
    type: Date,
    select: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Hash password before saving
UserSchema.pre('save', async function (next) {
  if (!this.password || !this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

module.exports = mongoose.model('User', UserSchema);
