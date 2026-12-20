const express = require('express');
const router = express.Router();
const Item = require('../models/Item');
const Claim = require('../models/Claim');
const authMiddleware = require('../middleware/authMiddleware');
const uploadImageMiddleware = require('../middleware/upload');
const { uploadImage, deleteImage } = require('../utils/cloudinaryUpload');
const { buildItemQuery, escapeRegex } = require('../utils/buildItemQuery');
const { itemCreateLimiter } = require('../middleware/rateLimiters');
const { validate } = require('../validators/validate');
const { itemBodyValidator } = require('../validators/itemValidators');
const { validateObjectId } = require('../validators/paramValidators');

const stripVerificationAnswer = (doc) => {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.verificationAnswer;
  return obj;
};

// POST /api/items (protected) — Create a new item
router.post(
  '/',
  authMiddleware,
  itemCreateLimiter,
  uploadImageMiddleware,
  itemBodyValidator,
  validate,
  async (req, res, next) => {
    let uploadedImage = null;
    try {
      const {
        itemName,
        description,
        type,
        location,
        date,
        contactInfo,
        verificationQuestion,
        verificationAnswer,
        handoverPoint,
      } = req.body;

      if (req.file) {
        uploadedImage = await uploadImage(req.file.buffer);
      }

      const item = new Item({
        itemName,
        description,
        type,
        location,
        date,
        contactInfo,
        ...(type === 'Found' && verificationQuestion ? { verificationQuestion } : {}),
        ...(type === 'Found' && verificationAnswer ? { verificationAnswer } : {}),
        ...(type === 'Found' && handoverPoint ? { handoverPoint } : {}),
        ...(uploadedImage ? { image: uploadedImage } : {}),
        postedBy: req.user.id,
      });

      const savedItem = await item.save();
      return res.status(201).json(stripVerificationAnswer(savedItem));
    } catch (err) {
      if (uploadedImage?.publicId) {
        await deleteImage(uploadedImage.publicId);
      }
      next(err);
    }
  }
);

// GET /api/items/search?name=xyz (public) — Indexed text search with regex fallback
// IMPORTANT: This route MUST be defined BEFORE GET /api/items/:id
router.get('/search', async (req, res) => {
  try {
    const rawName = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    if (!rawName) {
      return res.status(400).json({ message: 'Search query is required' });
    }

    const parsed = buildItemQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { filter, sortOption, pagination } = parsed;
    const { hasPagination, page, limit } = pagination;
    const skip = (page - 1) * limit;

    let items = [];
    let total = 0;

    if (rawName.length >= 2) {
      const textFilter = { ...filter, $text: { $search: rawName } };
      const textFind = Item.find(textFilter, { score: { $meta: 'textScore' } })
        .select('-verificationQuestion -verificationAnswer')
        .sort({ score: { $meta: 'textScore' }, ...sortOption })
        .populate('postedBy', 'name email')
        .lean();

      if (hasPagination) {
        [total, items] = await Promise.all([
          Item.countDocuments(textFilter),
          textFind.skip(skip).limit(limit),
        ]);
      } else {
        items = await textFind;
        total = items.length;
      }
    }

    if (total === 0) {
      const regex = new RegExp(escapeRegex(rawName), 'i');
      const regexClause = { $or: [{ itemName: regex }, { description: regex }] };
      const regexFilter = filter.$and
        ? { ...filter, $and: [...filter.$and, regexClause] }
        : { ...filter, ...regexClause };

      const regexFind = Item.find(regexFilter)
        .select('-verificationQuestion -verificationAnswer')
        .sort(sortOption)
        .populate('postedBy', 'name email')
        .lean();

      if (hasPagination) {
        [total, items] = await Promise.all([
          Item.countDocuments(regexFilter),
          regexFind.skip(skip).limit(limit),
        ]);
      } else {
        items = await regexFind;
      }
    }

    if (!hasPagination) {
      return res.status(200).json(items);
    }

    return res.status(200).json({
      items,
      total,
      page,
      pages: Math.ceil(total / limit),
      limit,
    });
  } catch (err) {
    console.error('Search error:', err.message);
    return res.status(500).json({ message: 'Server error during search' });
  }
});

// GET /api/items/mine (protected) — Current user's posted items with claimsReceivedCount
router.get('/mine', authMiddleware, async (req, res, next) => {
  try {
    const items = await Item.find({ postedBy: req.user.id })
      .select('-verificationAnswer')
      .sort({ createdAt: -1 })
      .lean();

    const itemIds = items.map((i) => i._id);
    const claimCounts = itemIds.length
      ? await Claim.aggregate([
          { $match: { item: { $in: itemIds } } },
          {
            $group: {
              _id: '$item',
              total: { $sum: 1 },
              pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
            },
          },
        ])
      : [];

    const countMap = new Map(
      claimCounts.map((c) => [c._id.toString(), { total: c.total, pending: c.pending }])
    );

    return res.status(200).json(
      items.map((item) => {
        const counts = countMap.get(item._id.toString()) || { total: 0, pending: 0 };
        return {
          ...item,
          status: item.status || 'open',
          claimsReceivedCount: counts.total,
          pendingClaimsCount: counts.pending,
        };
      })
    );
  } catch (err) {
    next(err);
  }
});
// GET /api/items (public) — Get items (supports optional pagination, filtering, sorting)
router.get('/', async (req, res) => {
  try {
    const parsed = buildItemQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { filter, sortOption, pagination } = parsed;
    const { hasPagination, page, limit } = pagination;

    const baseQuery = Item.find(filter)
      .select('-verificationQuestion -verificationAnswer')
      .sort(sortOption)
      .populate('postedBy', 'name email')
      .lean();

    if (!hasPagination) {
      const items = await baseQuery;
      return res.status(200).json(items);
    }

    const skip = (page - 1) * limit;
    const [total, items] = await Promise.all([
      Item.countDocuments(filter),
      baseQuery.skip(skip).limit(limit),
    ]);

    return res.status(200).json({
      items,
      total,
      page,
      pages: Math.ceil(total / limit),
      limit,
    });
  } catch (err) {
    console.error('Get all items error:', err.message);
    return res.status(500).json({ message: 'Server error while fetching items' });
  }
});

// GET /api/items/:id/verification (protected) — Return ONLY the verificationQuestion
router.get('/:id/verification', authMiddleware, validateObjectId('id'), validate, async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id).select('verificationQuestion type').lean();
    if (!item) {
      return res.status(404).json({ message: 'Item not found' });
    }
    return res.status(200).json({
      verificationQuestion: item.verificationQuestion || null,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/items/:id (public) — Get item by ID
router.get('/:id', validateObjectId('id'), validate, async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id)
      .select('-verificationQuestion -verificationAnswer')
      .populate('postedBy', 'name email')
      .lean();

    if (!item) {
      return res.status(404).json({ message: 'Item not found' });
    }

    return res.status(200).json(item);
  } catch (err) {
    next(err);
  }
});

// PUT /api/items/:id (protected) — Update an item
router.put(
  '/:id',
  authMiddleware,
  validateObjectId('id'),
  validate,
  uploadImageMiddleware,
  itemBodyValidator,
  validate,
  async (req, res, next) => {
    let newImage = null;
    try {
      const item = await Item.findById(req.params.id).select('+verificationAnswer');

      if (!item) {
        return res.status(404).json({ message: 'Item not found' });
      }

      if (item.postedBy.toString() !== req.user.id) {
        return res.status(403).json({ message: 'Not authorized to update this item' });
      }

      if ((item.status || 'open') !== 'open') {
        return res
          .status(400)
          .json({ message: 'Cannot edit an item that is already claimed or returned' });
      }

      const {
        itemName,
        description,
        type,
        location,
        date,
        contactInfo,
        verificationQuestion,
        verificationAnswer,
        handoverPoint,
      } = req.body;

      // Block edits to verificationQuestion/verificationAnswer once any claim exists
      const hasAnyClaim = await Claim.exists({ item: req.params.id });
      if (hasAnyClaim) {
        const qChanged =
          verificationQuestion !== undefined &&
          verificationQuestion !== (item.verificationQuestion || '');
        const aChanged =
          verificationAnswer !== undefined &&
          verificationAnswer !== (item.verificationAnswer || '');
        if (qChanged || aChanged) {
          return res.status(400).json({
            message: 'Cannot edit verification question or answer once a claim exists',
          });
        }
      }

      const oldPublicId = item.image?.publicId;
      const shouldRemove = req.body.removeImage === 'true';

      if (req.file) {
        newImage = await uploadImage(req.file.buffer);
      }

      const setFields = { itemName, description, type, location, date, contactInfo };
      if (type === 'Found') {
        if (verificationQuestion !== undefined) setFields.verificationQuestion = verificationQuestion;
        if (verificationAnswer !== undefined) setFields.verificationAnswer = verificationAnswer;
        if (handoverPoint !== undefined) setFields.handoverPoint = handoverPoint;
      }
      if (newImage) {
        setFields.image = newImage;
      }

      const updateQuery =
        !newImage && shouldRemove
          ? { $set: setFields, $unset: { image: 1 } }
          : { $set: setFields };

      const updatedItem = await Item.findByIdAndUpdate(req.params.id, updateQuery, {
        new: true,
        runValidators: true,
      })
        .select('-verificationAnswer')
        .populate('postedBy', 'name email');

      if ((newImage || shouldRemove) && oldPublicId) {
        await deleteImage(oldPublicId);
      }

      return res.status(200).json(stripVerificationAnswer(updatedItem));
    } catch (err) {
      if (newImage?.publicId) {
        await deleteImage(newImage.publicId);
      }
      next(err);
    }
  }
);

// DELETE /api/items/:id (protected) — Delete an item and its claims/proof images
router.delete('/:id', authMiddleware, validateObjectId('id'), validate, async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id);

    if (!item) {
      return res.status(404).json({ message: 'Item not found' });
    }

    if (item.postedBy.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to delete this item' });
    }

    const itemClaims = await Claim.find({ item: req.params.id }).select('proofImage').lean();
    await Item.findByIdAndDelete(req.params.id);
    await Claim.deleteMany({ item: req.params.id });

    if (item.image?.publicId) {
      await deleteImage(item.image.publicId);
    }
    for (const c of itemClaims) {
      if (c.proofImage?.publicId) {
        await deleteImage(c.proofImage.publicId);
      }
    }

    return res.status(200).json({ message: 'Item deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// Deprecated endpoint kept as 410 Gone for one release
router.patch('/:id/returned', authMiddleware, validateObjectId('id'), validate, (req, res) => {
  return res.status(410).json({
    message: 'This endpoint has been replaced by PATCH /api/claims/:id/confirm-handover',
  });
});

module.exports = router;
