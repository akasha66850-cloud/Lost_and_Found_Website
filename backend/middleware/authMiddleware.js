const jwt = require('jsonwebtoken');
const { verifyToken, createClerkClient } = require('@clerk/express');
const User = require('../models/User');

let cachedClerkClient = null;
const getClerkClient = () => {
  if (!cachedClerkClient && process.env.CLERK_SECRET_KEY) {
    cachedClerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  }
  return cachedClerkClient;
};

const syncClerkUser = async (clerkUserId) => {
  let user = await User.findOne({ clerkId: clerkUserId }).select('_id').lean();
  if (user) return user;

  const client = getClerkClient();
  if (!client) return null;

  const clerkUser = await client.users.getUser(clerkUserId);
  const primaryEmail =
    clerkUser.emailAddresses?.find((e) => e.id === clerkUser.primaryEmailAddressId)
      ?.emailAddress ||
    clerkUser.emailAddresses?.[0]?.emailAddress;

  if (!primaryEmail) return null;
  const normalizedEmail = primaryEmail.toLowerCase();
  const displayName =
    [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() ||
    clerkUser.username ||
    normalizedEmail.split('@')[0];

  // Link existing MongoDB account by email if present, otherwise create a new User record
  user = await User.findOneAndUpdate(
    { email: normalizedEmail },
    { $set: { clerkId: clerkUserId }, $setOnInsert: { name: displayName, email: normalizedEmail } },
    { new: true, upsert: true }
  )
    .select('_id')
    .lean();

  return user;
};

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers['authorization'];

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }

  const token = authHeader.split(' ')[1];

  // 1. Try Clerk session token when CLERK_SECRET_KEY is configured
  if (process.env.CLERK_SECRET_KEY) {
    try {
      const verified = await verifyToken(token, {
        secretKey: process.env.CLERK_SECRET_KEY,
      });
      if (verified?.sub) {
        const user = await syncClerkUser(verified.sub);
        if (!user) {
          return res.status(401).json({ message: 'User account could not be synced' });
        }
        req.user = { id: user._id.toString(), clerkId: verified.sub };
        return next();
      }
    } catch {
      // Fall through to local JWT verification (used by automated tests / legacy tokens)
    }
  }

  // 2. Fallback: local JWT verification
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // { id: user._id }
    return next();
  } catch {
    return res.status(401).json({ message: 'Token is not valid' });
  }
};

module.exports = authMiddleware;
