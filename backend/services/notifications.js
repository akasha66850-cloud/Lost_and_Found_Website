const User = require('../models/User');
const Item = require('../models/Item');
const Claim = require('../models/Claim');
const mailer = require('./mailer');
const {
  claimReceivedEmail,
  claimApprovedEmail,
  claimOnHoldEmail,
  claimRejectedEmail,
  handoverReminderEmail,
  handoverFailedEmail,
  handoverCompletedEmail,
  passwordResetEmail,
} = require('../templates/emails/claimTemplates');

const wantsEmail = (user, prefKey) => {
  if (!user || !user.email || user.emailNotifications === false) return false;
  if (prefKey && user.notificationPreferences && user.notificationPreferences[prefKey] === false) return false;
  return true;
};

const notifyClaimReceived = async ({ claimId }) => {
  try {
    const claim = await Claim.findById(claimId).lean();
    if (!claim) return;
    const [item, claimant] = await Promise.all([
      Item.findById(claim.item).select('itemName postedBy').lean(),
      User.findById(claim.claimant).select('name').lean(),
    ]);
    if (!item || !claimant) return;
    const owner = await User.findById(item.postedBy).select('email emailNotifications notificationPreferences').lean();
    if (!wantsEmail(owner, 'claimReceived')) return;

    const proofPreview = claim.answer || claim.details || claim.message || '';
    const msg = claimReceivedEmail({
      itemName: item.itemName,
      claimantName: claimant.name,
      kind: claim.kind || 'ownership',
      proofPreview,
    });
    await mailer.sendMail({ to: owner.email, ...msg });
  } catch (err) {
    console.error('notifyClaimReceived error:', err.message);
  }
};

const notifyClaimApprovedAndOnHold = async ({ claimId }) => {
  try {
    const claim = await Claim.findById(claimId).lean();
    if (!claim) return;
    const [item, claimant] = await Promise.all([
      Item.findById(claim.item).select('itemName postedBy handoverPoint').lean(),
      User.findById(claim.claimant).select('email emailNotifications notificationPreferences').lean(),
    ]);
    if (!item) return;

    const owner = await User.findById(item.postedBy).select('name email').lean();
    if (wantsEmail(claimant, 'claimDecision') && owner) {
      const msg = claimApprovedEmail({
        itemName: item.itemName,
        responseNote: claim.responseNote,
        ownerName: owner.name,
        ownerEmail: owner.email,
        handoverPoint: item.handoverPoint,
        deadline: claim.handover?.expiresAt,
      });
      await mailer.sendMail({ to: claimant.email, ...msg });
    }

    // Notify other pending claimants on this item that it is on hold (no contact info)
    const heldClaims = await Claim.find({
      item: item._id,
      _id: { $ne: claim._id },
      status: 'pending',
    })
      .select('claimant')
      .lean();

    if (heldClaims.length > 0) {
      const heldUsers = await User.find({
        _id: { $in: heldClaims.map((c) => c.claimant) },
      })
        .select('email emailNotifications notificationPreferences')
        .lean();

      const onHoldMsg = claimOnHoldEmail({ itemName: item.itemName });
      for (const u of heldUsers) {
        if (wantsEmail(u, 'claimDecision')) {
          await mailer.sendMail({ to: u.email, ...onHoldMsg });
        }
      }
    }
  } catch (err) {
    console.error('notifyClaimApprovedAndOnHold error:', err.message);
  }
};

const notifyClaimRejected = async ({ claimId }) => {
  try {
    const claim = await Claim.findById(claimId).lean();
    if (!claim) return;
    const [item, claimant] = await Promise.all([
      Item.findById(claim.item).select('itemName').lean(),
      User.findById(claim.claimant).select('email emailNotifications notificationPreferences').lean(),
    ]);
    if (!item || !wantsEmail(claimant, 'claimDecision')) return;

    const msg = claimRejectedEmail({
      itemName: item.itemName,
      responseNote: claim.responseNote,
    });
    await mailer.sendMail({ to: claimant.email, ...msg });
  } catch (err) {
    console.error('notifyClaimRejected error:', err.message);
  }
};

const notifyHandoverReminder = async ({ claim }) => {
  try {
    if (!claim) return;
    const item = await Item.findById(claim.item).select('itemName type postedBy').lean();
    if (!item) return;

    const [owner, claimant] = await Promise.all([
      User.findById(item.postedBy).select('email emailNotifications notificationPreferences').lean(),
      User.findById(claim.claimant).select('email emailNotifications notificationPreferences').lean(),
    ]);

    const ownerIsHolder = item.type === 'Found';
    const ownerConfirmed = ownerIsHolder
      ? Boolean(claim.handover?.holderConfirmedAt)
      : Boolean(claim.handover?.claimantConfirmedAt);
    const claimantConfirmed = ownerIsHolder
      ? Boolean(claim.handover?.claimantConfirmedAt)
      : Boolean(claim.handover?.holderConfirmedAt);

    const msg = handoverReminderEmail({
      itemName: item.itemName,
      deadline: claim.handover?.expiresAt,
    });

    if (!ownerConfirmed && wantsEmail(owner, 'handoverReminder')) {
      await mailer.sendMail({ to: owner.email, ...msg });
    }
    if (!claimantConfirmed && wantsEmail(claimant, 'handoverReminder')) {
      await mailer.sendMail({ to: claimant.email, ...msg });
    }
  } catch (err) {
    console.error('notifyHandoverReminder error:', err.message);
  }
};

const notifyHandoverFailed = async ({ claimId, triggeredByUserId = null, reason }) => {
  try {
    const claim = await Claim.findById(claimId).lean();
    if (!claim) return;
    const item = await Item.findById(claim.item).select('itemName postedBy').lean();
    if (!item) return;

    const [owner, claimant] = await Promise.all([
      User.findById(item.postedBy).select('email emailNotifications notificationPreferences').lean(),
      User.findById(claim.claimant).select('email emailNotifications notificationPreferences').lean(),
    ]);

    const msg = handoverFailedEmail({
      itemName: item.itemName,
      reason: reason || claim.responseNote,
    });

    const triggerStr = triggeredByUserId ? triggeredByUserId.toString() : null;
    if (wantsEmail(owner, 'handoverReminder') && (!triggerStr || owner._id.toString() !== triggerStr)) {
      await mailer.sendMail({ to: owner.email, ...msg });
    }
    if (wantsEmail(claimant, 'handoverReminder') && (!triggerStr || claimant._id.toString() !== triggerStr)) {
      await mailer.sendMail({ to: claimant.email, ...msg });
    }
  } catch (err) {
    console.error('notifyHandoverFailed error:', err.message);
  }
};

const notifyHandoverCompleted = async ({ claimId }) => {
  try {
    const claim = await Claim.findById(claimId).lean();
    if (!claim) return;
    const item = await Item.findById(claim.item).select('itemName postedBy').lean();
    if (!item) return;

    const [owner, claimant] = await Promise.all([
      User.findById(item.postedBy).select('email emailNotifications notificationPreferences').lean(),
      User.findById(claim.claimant).select('email emailNotifications notificationPreferences').lean(),
    ]);

    const msg = handoverCompletedEmail({ itemName: item.itemName });
    if (wantsEmail(owner)) {
      await mailer.sendMail({ to: owner.email, ...msg });
    }
    if (wantsEmail(claimant)) {
      await mailer.sendMail({ to: claimant.email, ...msg });
    }
  } catch (err) {
    console.error('notifyHandoverCompleted error:', err.message);
  }
};


const notifyPasswordReset = async ({ user, resetToken }) => {
  try {
    if (!user?.email || !resetToken) return;
    const msg = passwordResetEmail({ name: user.name, resetToken });
    await mailer.sendMail({ to: user.email, ...msg });
  } catch (err) {
    console.error('notifyPasswordReset error:', err.message);
  }
};

module.exports = {
  notifyPasswordReset,
  notifyClaimReceived,
  notifyClaimApprovedAndOnHold,
  notifyClaimRejected,
  notifyHandoverReminder,
  notifyHandoverFailed,
  notifyHandoverCompleted,
};
