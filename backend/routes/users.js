const express = require('express');
const router = express.Router();
const User = require('../models/User');
const authMiddleware = require('../middleware/authMiddleware');

router.use(authMiddleware);

const PREF_KEYS = ['claimReceived', 'claimDecision', 'handoverReminder', 'matchingItems'];

const formatPrefs = (user) => {
  const np = user?.notificationPreferences || {};
  return {
    claimReceived: np.claimReceived !== false,
    claimDecision: np.claimDecision !== false,
    handoverReminder: np.handoverReminder !== false,
    matchingItems: np.matchingItems !== false,
  };
};

// GET /api/users/me — Return current authenticated MongoDB user profile
router.get('/me', async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id)
      .select('_id name email emailNotifications notificationPreferences createdAt')
      .lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.status(200).json({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      emailNotifications: user.emailNotifications !== false,
      preferences: formatPrefs(user),
      createdAt: user.createdAt,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/users/me — Update display name
router.patch('/me', async (req, res, next) => {
  try {
    const rawName = req.body?.name;
    if (typeof rawName !== 'string') {
      return res.status(400).json({ message: 'Name must be a string' });
    }
    const cleanName = rawName.replace(/<[^>]*>/g, '').trim();
    if (cleanName.length < 2 || cleanName.length > 50) {
      return res.status(400).json({ message: 'Name must be between 2 and 50 characters' });
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: { name: cleanName } },
      { new: true }
    )
      .select('_id name email emailNotifications notificationPreferences createdAt')
      .lean();

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.status(200).json({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      emailNotifications: user.emailNotifications !== false,
      preferences: formatPrefs(user),
      createdAt: user.createdAt,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/me/preferences
router.get('/me/preferences', async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id)
      .select('emailNotifications notificationPreferences')
      .lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.status(200).json({
      emailNotifications: user.emailNotifications !== false,
      preferences: formatPrefs(user),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/users/me/preferences
router.patch('/me/preferences', async (req, res, next) => {
  try {
    const { emailNotifications, preferences } = req.body || {};
    const update = {};

    if (emailNotifications !== undefined) {
      if (typeof emailNotifications !== 'boolean') {
        return res.status(400).json({ message: 'emailNotifications must be a boolean' });
      }
      update.emailNotifications = emailNotifications;
    }

    if (preferences !== undefined) {
      if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
        return res.status(400).json({ message: 'preferences must be an object' });
      }
      for (const key of Object.keys(preferences)) {
        if (!PREF_KEYS.includes(key)) {
          return res.status(400).json({ message: `Unknown preference key: ${key}` });
        }
        if (typeof preferences[key] !== 'boolean') {
          return res.status(400).json({ message: `${key} must be a boolean` });
        }
        update[`notificationPreferences.${key}`] = preferences[key];
      }
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ message: 'emailNotifications or preferences must be provided' });
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: update },
      { new: true }
    )
      .select('emailNotifications notificationPreferences')
      .lean();

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.status(200).json({
      emailNotifications: user.emailNotifications !== false,
      preferences: formatPrefs(user),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;