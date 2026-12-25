const express = require('express');
const { waitUntil } = require('@vercel/functions');

// Keep fire-and-forget mail alive on Vercel Serverless after res.json() returns
const runInBackground = (promise) => {
  const safe = Promise.resolve(promise).catch(() => {});
  try {
    waitUntil(safe);
  } catch {
    // No-op outside Vercel request context (local / unit tests)
  }
};

const router = express.Router();
const Claim = require('../models/Claim');
const Item = require('../models/Item');
const authMiddleware = require('../middleware/authMiddleware');
const uploadImageMiddleware = require('../middleware/upload');
const { uploadImage, deleteImage } = require('../utils/cloudinaryUpload');
const { expireOverdueClaims } = require('../utils/claimExpiry');
const {
  notifyClaimReceived,
  notifyClaimApprovedAndOnHold,
  notifyClaimRejected,
  notifyHandoverFailed,
  notifyHandoverCompleted,
} = require('../services/notifications');
const { claimLimiter } = require('../middleware/rateLimiters');
const { validate } = require('../validators/validate');
const {
  createClaimValidator,
  responseNoteValidator,
  failReasonValidator,
} = require('../validators/claimValidators');
const { validateObjectId } = require('../validators/paramValidators');

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

const normalizeLegacyClaim = (claim) => {
  const kind = claim.kind || 'ownership';
  const status =
    claim.status === 'approved' && claim.item?.status === 'returned'
      ? 'completed'
      : claim.status;
  const answer =
    claim.answer || (kind === 'ownership' ? claim.message : undefined);
  const details =
    claim.details || (kind === 'found_report' ? claim.message : undefined);
  return { ...claim, kind, status, answer, details };
};

router.use(authMiddleware);

// POST /api/claims/item/:itemId — Submit an ownership claim or found_report (multipart with optional proofImage)
router.post(
  '/item/:itemId',
  claimLimiter,
  validateObjectId('itemId'),
  uploadImageMiddleware,
  createClaimValidator,
  validate,
  async (req, res, next) => {
    let uploadedProof = null;
    try {
      const { itemId } = req.params;
      const { kind } = req.body;
      const answer = typeof req.body.answer === 'string' ? req.body.answer.trim() : '';
      const details = typeof req.body.details === 'string' ? req.body.details.trim() : '';

      const item = await Item.findById(itemId);
      if (!item) {
        return res.status(404).json({ message: 'Item not found' });
      }

      if (item.postedBy.toString() === req.user.id) {
        return res.status(403).json({ message: 'You cannot respond to your own item' });
      }

      if ((item.status || 'open') !== 'open') {
        return res.status(409).json({ message: 'This item is no longer open for claims' });
      }

      // Enforce kind <-> item.type matching
      if (item.type === 'Found' && kind !== 'ownership') {
        return res
          .status(400)
          .json({ message: 'Found items only accept ownership claims' });
      }
      if (item.type === 'Lost' && kind !== 'found_report') {
        return res
          .status(400)
          .json({ message: 'Lost items only accept found reports' });
      }

      // Validate proof text length per kind
      if (kind === 'ownership') {
        if (item.verificationQuestion && (answer.length < 10 || answer.length > 300)) {
          return res
            .status(400)
            .json({ message: 'Answer must be between 10 and 300 characters' });
        }
        if (!item.verificationQuestion && (answer.length < 10 || answer.length > 300)) {
          return res
            .status(400)
            .json({ message: 'Answer must be between 10 and 300 characters' });
        }
      } else if (kind === 'found_report') {
        if (details.length < 10 || details.length > 500) {
          return res
            .status(400)
            .json({ message: 'Details must be between 10 and 500 characters' });
        }
      }

      // Attempt limits: max 2 per user per item (any status), max 5 pending overall
      const [itemAttempts, activePendingCount] = await Promise.all([
        Claim.countDocuments({ item: itemId, claimant: req.user.id }),
        Claim.countDocuments({ claimant: req.user.id, status: 'pending' }),
      ]);

      if (itemAttempts >= 2) {
        return res
          .status(429)
          .json({ message: 'Maximum 2 claim attempts allowed per item' });
      }
      if (activePendingCount >= 5) {
        return res
          .status(429)
          .json({ message: 'Maximum 5 active pending claims allowed at a time' });
      }

      if (req.file) {
        uploadedProof = await uploadImage(req.file.buffer);
      }

      const now = new Date();
      const claim = await Claim.create({
        item: item._id,
        claimant: req.user.id,
        kind,
        ...(kind === 'ownership' ? { answer } : { details }),
        ...(uploadedProof ? { proofImage: uploadedProof } : {}),
        status: 'pending',
        expiresAt: new Date(now.getTime() + FOURTEEN_DAYS_MS),
        history: [{ status: 'pending', at: now, by: req.user.id }],
      });

      // Fire-and-forget so mail latency/failures never block or alter the API response
      runInBackground(notifyClaimReceived({ claimId: claim._id }));
      return res.status(201).json(claim);
    } catch (err) {
      if (uploadedProof?.publicId) {
        await deleteImage(uploadedProof.publicId);
      }
      if (err.code === 11000) {
        return res
          .status(409)
          .json({ message: 'You already have a pending claim on this item' });
      }
      next(err);
    }
  }
);

// GET /api/claims/mine — Claims submitted by the current user
router.get('/mine', async (req, res, next) => {
  try {
    await expireOverdueClaims();

    const claims = await Claim.find({ claimant: req.user.id })
      .sort({ createdAt: -1 })
      .populate({
        path: 'item',
        select: 'itemName type image status handoverPoint contactInfo postedBy',
        populate: { path: 'postedBy', select: 'name email' },
      })
      .lean();

    const sanitized = claims.map((raw) => {
      const claim = normalizeLegacyClaim(raw);
      const isTrusted = claim.status === 'approved' || claim.status === 'completed';

      if (claim.item && !isTrusted) {
        const { contactInfo, handoverPoint, postedBy, ...restItem } = claim.item;
        return { ...claim, item: restItem };
      }

      if (claim.item && isTrusted) {
        const ownerContact = claim.item.postedBy
          ? { name: claim.item.postedBy.name, email: claim.item.postedBy.email }
          : undefined;
        const { postedBy, ...restItem } = claim.item;
        return {
          ...claim,
          item: { ...restItem, ownerContact },
        };
      }

      return claim;
    });

    return res.status(200).json(sanitized);
  } catch (err) {
    next(err);
  }
});

// GET /api/claims/received/count — Lightweight pending claims count for sidebar badge
router.get('/received/count', async (req, res, next) => {
  try {
    const myItems = await Item.find({ postedBy: req.user.id }).select('_id').lean();
    if (myItems.length === 0) {
      return res.status(200).json({ pendingCount: 0 });
    }
    const pendingCount = await Claim.countDocuments({
      item: { $in: myItems.map((it) => it._id) },
      status: 'pending',
    });
    return res.status(200).json({ pendingCount });
  } catch (err) {
    next(err);
  }
});

// GET /api/claims/received — Claims on items owned by the current user
router.get('/received', async (req, res, next) => {
  try {
    await expireOverdueClaims();

    const myItems = await Item.find({ postedBy: req.user.id })
      .select('+verificationAnswer itemName type image status handoverPoint verificationQuestion')
      .lean();

    const itemMap = new Map(myItems.map((it) => [it._id.toString(), it]));
    const myItemIds = myItems.map((it) => it._id);

    const claims = await Claim.find({ item: { $in: myItemIds } })
      .sort({ createdAt: -1 })
      .populate('claimant', 'name email createdAt')
      .lean();

    const claimantIds = [...new Set(claims.map((c) => c.claimant?._id?.toString()).filter(Boolean))];
    const completedAgg =
      claimantIds.length > 0
        ? await Claim.aggregate([
            {
              $match: {
                claimant: { $in: claims.map((c) => c.claimant._id) },
                status: 'completed',
              },
            },
            { $group: { _id: '$claimant', count: { $sum: 1 } } },
          ])
        : [];
    const completedMap = new Map(completedAgg.map((r) => [r._id.toString(), r.count]));

    const nowMs = Date.now();
    const enriched = claims.map((raw) => {
      const claim = normalizeLegacyClaim(raw);
      const itemDoc = itemMap.get(claim.item.toString());
      const isTrusted = claim.status === 'approved' || claim.status === 'completed';

      const claimantId = claim.claimant?._id?.toString();
      const createdMs = claim.claimant?.createdAt
        ? new Date(claim.claimant.createdAt).getTime()
        : nowMs;
      const accountAgeDays = Math.max(0, Math.floor((nowMs - createdMs) / (24 * 60 * 60 * 1000)));
      const completedReturns = claimantId ? completedMap.get(claimantId) || 0 : 0;

      // Never expose claimant email before approval
      const claimantInfo = claim.claimant
        ? {
            _id: claim.claimant._id,
            name: claim.claimant.name,
            accountAgeDays,
            completedReturns,
            ...(isTrusted ? { email: claim.claimant.email } : {}),
          }
        : null;

      return {
        ...claim,
        claimant: claimantInfo,
        item: itemDoc
          ? {
              _id: itemDoc._id,
              itemName: itemDoc.itemName,
              type: itemDoc.type,
              image: itemDoc.image,
              status: itemDoc.status || 'open',
              handoverPoint: itemDoc.handoverPoint,
              verificationQuestion: itemDoc.verificationQuestion,
              expectedAnswer: itemDoc.verificationAnswer || null,
            }
          : null,
      };
    });

    return res.status(200).json(enriched);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/claims/:id/approve — Approve a pending claim (owner only; leaves other pending claims in queue)
router.patch(
  '/:id/approve',
  validateObjectId('id'),
  responseNoteValidator,
  validate,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const trimmedNote = req.body.responseNote || undefined;

      const claim = await Claim.findById(id).populate('item');
      if (!claim || !claim.item) {
        return res.status(404).json({ message: 'Claim not found' });
      }

      if (claim.item.postedBy.toString() !== req.user.id) {
        return res.status(403).json({ message: 'Not authorized to approve this claim' });
      }

      if (claim.status !== 'pending') {
        return res.status(409).json({ message: 'Only pending claims can be approved' });
      }

      // Atomic conditional update prevents two concurrent approvals from both succeeding on standalone MongoDB
      const prevItemStatus = claim.item.status;
      const claimedItem = await Item.findOneAndUpdate(
        { _id: claim.item._id, $or: [{ status: 'open' }, { status: { $exists: false } }] },
        { $set: { status: 'claimed' } },
        { new: true }
      );
      if (!claimedItem) {
        return res.status(409).json({ message: 'Item is no longer open' });
      }

      const now = new Date();
      const handoverExpiresAt = new Date(now.getTime() + SEVEN_DAYS_MS);
      let approvedClaim;
      try {
        approvedClaim = await Claim.findOneAndUpdate(
          { _id: claim._id, status: 'pending' },
          {
            $set: {
              status: 'approved',
              respondedAt: now,
              'handover.expiresAt': handoverExpiresAt,
              ...(trimmedNote ? { responseNote: trimmedNote } : {}),
            },
            $push: { history: { status: 'approved', at: now, by: req.user.id } },
          },
          { new: true }
        );
      } catch (claimErr) {
        await Item.updateOne(
          { _id: claim.item._id, status: 'claimed' },
          prevItemStatus ? { $set: { status: prevItemStatus } } : { $unset: { status: 1 } }
        );
        throw claimErr;
      }

      if (!approvedClaim) {
        await Item.updateOne(
          { _id: claim.item._id, status: 'claimed' },
          prevItemStatus ? { $set: { status: prevItemStatus } } : { $unset: { status: 1 } }
        );
        return res.status(409).json({ message: 'Claim is no longer pending' });
      }

      // Leave other pending claims in the queue (on hold) rather than auto-rejecting
      const heldClaimsCount = await Claim.countDocuments({
        item: claim.item._id,
        _id: { $ne: claim._id },
        status: 'pending',
      });

      runInBackground(notifyClaimApprovedAndOnHold({ claimId: approvedClaim._id }));
      return res.status(200).json({
        claim: approvedClaim,
        item: claimedItem,
        heldClaimsCount,
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/claims/:id/reject — Reject a pending claim (owner only)
router.patch(
  '/:id/reject',
  validateObjectId('id'),
  responseNoteValidator,
  validate,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const trimmedNote = req.body.responseNote || undefined;

      const claim = await Claim.findById(id).populate('item');
      if (!claim || !claim.item) {
        return res.status(404).json({ message: 'Claim not found' });
      }

      if (claim.item.postedBy.toString() !== req.user.id) {
        return res.status(403).json({ message: 'Not authorized to reject this claim' });
      }

      const now = new Date();
      const updatedClaim = await Claim.findOneAndUpdate(
        { _id: claim._id, status: 'pending' },
        {
          $set: {
            status: 'rejected',
            respondedAt: now,
            ...(trimmedNote ? { responseNote: trimmedNote } : {}),
          },
          $push: { history: { status: 'rejected', at: now, by: req.user.id } },
        },
        { new: true }
      );

      if (!updatedClaim) {
        return res.status(409).json({ message: 'Only pending claims can be rejected' });
      }

      runInBackground(notifyClaimRejected({ claimId: updatedClaim._id }));
      return res.status(200).json(updatedClaim);
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/claims/:id/cancel — Cancel a pending claim (claimant only)
router.patch('/:id/cancel', validateObjectId('id'), validate, async (req, res, next) => {
  try {
    const { id } = req.params;

    const claim = await Claim.findById(id);
    if (!claim) {
      return res.status(404).json({ message: 'Claim not found' });
    }

    if (claim.claimant.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to cancel this claim' });
    }

    const now = new Date();
    const updatedClaim = await Claim.findOneAndUpdate(
      { _id: claim._id, status: 'pending' },
      {
        $set: { status: 'cancelled' },
        $push: { history: { status: 'cancelled', at: now, by: req.user.id } },
      },
      { new: true }
    );

    if (!updatedClaim) {
      return res.status(409).json({ message: 'Only pending claims can be cancelled' });
    }

    return res.status(200).json(updatedClaim);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/claims/:id/confirm-handover — Two-sided handover confirmation
router.patch('/:id/confirm-handover', validateObjectId('id'), validate, async (req, res, next) => {
  try {
    const { id } = req.params;
    const claim = await Claim.findById(id).populate('item');
    if (!claim || !claim.item) {
      return res.status(404).json({ message: 'Claim not found' });
    }

    const isOwner = claim.item.postedBy.toString() === req.user.id;
    const isClaimant = claim.claimant.toString() === req.user.id;
    if (!isOwner && !isClaimant) {
      return res.status(403).json({ message: 'Not authorized to confirm this handover' });
    }

    if (claim.status !== 'approved') {
      return res.status(409).json({ message: 'Only approved claims can confirm handover' });
    }

    // Found item: owner = holder, claimant = receiver. Lost item: claimant = holder, owner = receiver.
    const isHolder = claim.item.type === 'Found' ? isOwner : isClaimant;
    const fieldToSet = isHolder ? 'handover.holderConfirmedAt' : 'handover.claimantConfirmedAt';
    const alreadyConfirmed = isHolder
      ? Boolean(claim.handover?.holderConfirmedAt)
      : Boolean(claim.handover?.claimantConfirmedAt);

    if (alreadyConfirmed) {
      return res.status(409).json({ message: 'You have already confirmed your part of the handover' });
    }

    const now = new Date();
    const updatedClaim = await Claim.findOneAndUpdate(
      { _id: claim._id, status: 'approved', [fieldToSet]: { $exists: false } },
      { $set: { [fieldToSet]: now } },
      { new: true }
    );

    if (!updatedClaim) {
      return res.status(409).json({ message: 'Handover confirmation could not be applied' });
    }

    // If both sides have confirmed, atomically complete claim and mark item returned
    if (updatedClaim.handover?.holderConfirmedAt && updatedClaim.handover?.claimantConfirmedAt) {
      const completedClaim = await Claim.findOneAndUpdate(
        { _id: claim._id, status: 'approved' },
        {
          $set: { status: 'completed' },
          $push: { history: { status: 'completed', at: now, by: req.user.id } },
        },
        { new: true }
      );
      const returnedItem = await Item.findOneAndUpdate(
        { _id: claim.item._id, status: 'claimed' },
        { $set: { status: 'returned' } },
        { new: true }
      );
      runInBackground(notifyHandoverCompleted({ claimId: (completedClaim || updatedClaim)._id }));
      return res.status(200).json({ claim: completedClaim || updatedClaim, item: returnedItem });
    }

    return res.status(200).json({ claim: updatedClaim, item: claim.item });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/claims/:id/fail — Mark an approved handover as failed and reopen item
router.patch(
  '/:id/fail',
  validateObjectId('id'),
  failReasonValidator,
  validate,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const claim = await Claim.findById(id).populate('item');
      if (!claim || !claim.item) {
        return res.status(404).json({ message: 'Claim not found' });
      }

      const isOwner = claim.item.postedBy.toString() === req.user.id;
      const isClaimant = claim.claimant.toString() === req.user.id;
      if (!isOwner && !isClaimant) {
        return res.status(403).json({ message: 'Not authorized to fail this handover' });
      }

      const now = new Date();
      const reason = req.body.reason || 'Handover marked as failed';

      const failedClaim = await Claim.findOneAndUpdate(
        { _id: claim._id, status: 'approved' },
        {
          $set: {
            status: 'failed',
            responseNote: reason,
            respondedAt: now,
          },
          $push: { history: { status: 'failed', at: now, by: req.user.id } },
        },
        { new: true }
      );

      if (!failedClaim) {
        return res.status(409).json({ message: 'Only approved claims can be marked as failed' });
      }

      const reopenedItem = await Item.findOneAndUpdate(
        { _id: claim.item._id, status: 'claimed' },
        { $set: { status: 'open' } },
        { new: true }
      );

      if (failedClaim.proofImage?.publicId) {
        await deleteImage(failedClaim.proofImage.publicId);
      }

      runInBackground(notifyHandoverFailed({ claimId: failedClaim._id, triggeredByUserId: req.user.id, reason }));
      return res.status(200).json({ claim: failedClaim, item: reopenedItem });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
