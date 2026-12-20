const mongoose = require('mongoose');

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

const ClaimSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
      index: true,
    },
    claimant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    kind: {
      type: String,
      enum: ['ownership', 'found_report'],
      default: 'ownership',
    },
    answer: {
      type: String,
      trim: true,
      maxlength: [300, 'Answer cannot exceed 300 characters'],
    },
    details: {
      type: String,
      trim: true,
      maxlength: [500, 'Details cannot exceed 500 characters'],
    },
    // Legacy field kept for backward compatibility with existing claims
    message: {
      type: String,
      trim: true,
      maxlength: [500, 'Proof message cannot exceed 500 characters'],
    },
    proofImage: {
      url: { type: String },
      publicId: { type: String },
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'completed', 'rejected', 'cancelled', 'expired', 'failed'],
      default: 'pending',
    },
    responseNote: {
      type: String,
      trim: true,
      maxlength: [300, 'Response note cannot exceed 300 characters'],
    },
    reminderSentAt: {
      type: Date,
      default: null,
    },
    respondedAt: {
      type: Date,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + FOURTEEN_DAYS_MS),
    },
    handover: {
      holderConfirmedAt: { type: Date },
      claimantConfirmedAt: { type: Date },
      expiresAt: { type: Date },
    },
    history: [
      {
        status: { type: String, required: true },
        at: { type: Date, default: Date.now },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      },
    ],
  },
  { timestamps: true }
);

// Prevent duplicate pending claims by the same user on the same item
ClaimSchema.index(
  { item: 1, claimant: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
ClaimSchema.index({ status: 1, expiresAt: 1 });
ClaimSchema.index({ status: 1, 'handover.expiresAt': 1 });
ClaimSchema.index({ status: 1, reminderSentAt: 1, 'handover.expiresAt': 1 });

module.exports = mongoose.model('Claim', ClaimSchema);
