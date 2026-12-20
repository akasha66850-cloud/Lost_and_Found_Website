const Claim = require('../models/Claim');
const Item = require('../models/Item');
const { deleteImage } = require('./cloudinaryUpload');
const {
  notifyHandoverFailed,
  notifyHandoverReminder,
} = require('../services/notifications');

const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Idempotent expiry & reminder sweep (safe for concurrent instances and lazy read checks).
 * Each transition uses an atomic findOneAndUpdate winner check so double runs never send duplicate emails.
 */
const expireOverdueClaims = async (now = new Date()) => {
  let expiredCount = 0;
  let failedCount = 0;
  let reminderCount = 0;

  // 1. Expire overdue pending claims (no email sent)
  while (true) {
    const claim = await Claim.findOneAndUpdate(
      { status: 'pending', expiresAt: { $lt: now } },
      {
        $set: { status: 'expired' },
        $push: { history: { status: 'expired', at: now } },
      },
      { new: false }
    );
    if (!claim) break;
    expiredCount += 1;
    if (claim.proofImage?.publicId) {
      await deleteImage(claim.proofImage.publicId);
    }
  }

  // 2. Fail overdue approved handovers, reopen item, and notify both parties
  while (true) {
    const claim = await Claim.findOneAndUpdate(
      { status: 'approved', 'handover.expiresAt': { $lt: now } },
      {
        $set: {
          status: 'failed',
          responseNote: 'Handover window expired',
          respondedAt: now,
        },
        $push: { history: { status: 'failed', at: now } },
      },
      { new: false }
    );
    if (!claim) break;
    failedCount += 1;

    await Item.findOneAndUpdate(
      { _id: claim.item, status: 'claimed' },
      { $set: { status: 'open' } }
    );

    if (claim.proofImage?.publicId) {
      await deleteImage(claim.proofImage.publicId);
    }

    notifyHandoverFailed({
      claimId: claim._id,
      triggeredByUserId: null,
      reason: 'Handover window expired',
    }).catch(() => {});
  }

  // 3. Send 5-day handover reminders (handover.expiresAt <= now + 2 days and > now, reminderSentAt null)
  const twoDaysFromNow = new Date(now.getTime() + TWO_DAYS_MS);
  while (true) {
    const claim = await Claim.findOneAndUpdate(
      {
        status: 'approved',
        reminderSentAt: null,
        'handover.expiresAt': { $lte: twoDaysFromNow, $gt: now },
        $or: [
          { 'handover.holderConfirmedAt': { $exists: false } },
          { 'handover.claimantConfirmedAt': { $exists: false } },
        ],
      },
      { $set: { reminderSentAt: now } },
      { new: true }
    ).lean();

    if (!claim) break;
    reminderCount += 1;

    notifyHandoverReminder({ claim }).catch(() => {});
  }

  return { expiredCount, failedCount };
};

module.exports = { expireOverdueClaims };
