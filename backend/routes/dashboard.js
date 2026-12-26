const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Item = require('../models/Item');
const Claim = require('../models/Claim');
const authMiddleware = require('../middleware/authMiddleware');

router.use(authMiddleware);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// GET /api/dashboard/stats?months=6 — Real MongoDB aggregations for analytics dashboard
router.get('/stats', async (req, res, next) => {
  try {
    let months = 6;
    if (req.query.months !== undefined) {
      const parsed = Number(req.query.months);
      if (!Number.isInteger(parsed) || ![3, 6, 12].includes(parsed)) {
        return res.status(400).json({ message: 'months must be 3, 6, or 12' });
      }
      months = parsed;
    }

    const now = new Date();
    const startMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
    const userObjectId = new mongoose.Types.ObjectId(req.user.id);

    const [
      itemFacet,
      monthlyAgg,
      topLocationsAgg,
      recentItems,
      recentHandovers,
      myItems,
    ] = await Promise.all([
      Item.aggregate([
        {
          $facet: {
            counts: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  lost: { $sum: { $cond: [{ $eq: ['$type', 'Lost'] }, 1, 0] } },
                  found: { $sum: { $cond: [{ $eq: ['$type', 'Found'] }, 1, 0] } },
                  open: {
                    $sum: {
                      $cond: [
                        { $or: [{ $eq: ['$status', 'open'] }, { $not: ['$status'] }] },
                        1,
                        0,
                      ],
                    },
                  },
                  claimed: { $sum: { $cond: [{ $eq: ['$status', 'claimed'] }, 1, 0] } },
                  returned: { $sum: { $cond: [{ $eq: ['$status', 'returned'] }, 1, 0] } },
                },
              },
            ],
          },
        },
      ]),
      Item.aggregate([
        { $match: { createdAt: { $gte: startMonth } } },
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' },
            },
            lost: { $sum: { $cond: [{ $eq: ['$type', 'Lost'] }, 1, 0] } },
            found: { $sum: { $cond: [{ $eq: ['$type', 'Found'] }, 1, 0] } },
          },
        },
      ]),
      Item.aggregate([
        { $match: { location: { $exists: true, $ne: '' } } },
        { $group: { _id: '$location', count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 5 },
        { $project: { _id: 0, location: '$_id', count: 1 } },
      ]),
      Item.find({})
        .select('itemName type status location date createdAt image')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      Claim.find({ status: 'completed' })
        .select('item updatedAt createdAt')
        .populate('item', 'itemName type location image')
        .sort({ updatedAt: -1 })
        .limit(5)
        .lean(),
      Item.find({ postedBy: userObjectId }).select('_id').lean(),
    ]);

    const c = itemFacet?.[0]?.counts?.[0] || {
      total: 0,
      lost: 0,
      found: 0,
      open: 0,
      claimed: 0,
      returned: 0,
    };

    const pendingClaimsCount = myItems.length
      ? await Claim.countDocuments({
          item: { $in: myItems.map((i) => i._id) },
          status: 'pending',
        })
      : 0;

    // Build continuous month series for the last N months
    const monthLookup = new Map();
    for (const row of monthlyAgg) {
      const key = `${row._id.year}-${String(row._id.month).padStart(2, '0')}`;
      monthLookup.set(key, { lost: row.lost, found: row.found });
    }

    const monthlyTrends = [];
    for (let i = 0; i < months; i++) {
      const d = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + i, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const counts = monthLookup.get(key) || { lost: 0, found: 0 };
      monthlyTrends.push({
        month: key,
        label: `${MONTH_NAMES[m - 1]} ${String(y).slice(-2)}`,
        lost: counts.lost,
        found: counts.found,
      });
    }

    const recoveryRate = c.total > 0 ? Math.round((c.returned / c.total) * 1000) / 10 : 0;

    res.set('Cache-Control', 'private, max-age=15, stale-while-revalidate=30');
    return res.status(200).json({
      totals: {
        total: c.total,
        lost: c.lost,
        found: c.found,
        returned: c.returned,
      },
      statusBreakdown: {
        open: c.open,
        claimed: c.claimed,
        returned: c.returned,
      },
      recoveryRate,
      pendingClaimsCount,
      monthlyTrends,
      recentItems: recentItems.map((it) => ({
        ...it,
        status: it.status || 'open',
      })),
      recentHandovers: recentHandovers.map((h) => ({
        _id: h._id,
        item: h.item || null,
        completedAt: h.updatedAt || h.createdAt,
      })),
      topLocations: topLocationsAgg,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;