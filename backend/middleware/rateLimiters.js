const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const rateLimitMessage = { message: 'Too many requests, try again later' };

const baseOptions = {
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimitMessage,
};

// General API limiter: 100 requests / 15 min per IP
const generalLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 100 : 500,
});

// Login limiter: 10 failed attempts / 15 min per IP
const loginLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
});

// Register limiter: 10 requests / 15 min per IP
const registerLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  max: 10,
});

// Claim creation limiter: 10 per hour per authenticated user
const claimLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
});

// Item creation limiter: 20 per hour per authenticated user
const itemCreateLimiter = rateLimit({
  ...baseOptions,
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
});

// Forgot-password limiter: 5 requests / 15 min per IP
const forgotPasswordLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  max: 5,
});

// Per-email forgot-password limiter: 5 requests / 15 min per email
const forgotPasswordEmailLimiter = rateLimit({
  ...baseOptions,
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email || ipKeyGenerator(req.ip);
  },
});

module.exports = {
  forgotPasswordEmailLimiter,
  forgotPasswordLimiter,
  generalLimiter,
  loginLimiter,
  registerLimiter,
  claimLimiter,
  itemCreateLimiter,
};
