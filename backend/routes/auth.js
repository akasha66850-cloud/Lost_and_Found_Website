const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { loginLimiter, registerLimiter, forgotPasswordLimiter, forgotPasswordEmailLimiter } = require('../middleware/rateLimiters');
const { notifyPasswordReset } = require('../services/notifications');
const { validate } = require('../validators/validate');
const { registerValidator, loginValidator, forgotPasswordValidator, resetPasswordValidator } = require('../validators/authValidators');

// POST /api/register
router.post('/register', registerLimiter, registerValidator, validate, async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    // Password is hashed via pre-save hook in User model (bcrypt cost 10)
    const user = new User({ name, email, password });
    await user.save();

    return res.status(201).json({ message: 'User registered successfully' });
  } catch (err) {
    next(err);
  }
});

// POST /api/login
router.post('/login', loginLimiter, loginValidator, validate, async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    const token = jwt.sign(
      { id: user._id },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );

    return res.status(200).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (err) {
    next(err);
  }
});


// POST /api/forgot-password
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  forgotPasswordValidator,
  validate,
  forgotPasswordEmailLimiter,
  async (req, res, next) => {
    try {
      const email = req.body.email.toLowerCase();
      const user = await User.findOne({ email });

      if (user) {
        const resetToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');

        user.resetPasswordTokenHash = tokenHash;
        user.resetPasswordExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
        await user.save();

        notifyPasswordReset({ user, resetToken }).catch(() => {});
      }

      // Always return 200 to avoid leaking whether an email is registered
      return res.status(200).json({
        message: 'If an account with that email exists, a password reset link has been sent.',
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/reset-password
router.post(
  '/reset-password',
  loginLimiter,
  resetPasswordValidator,
  validate,
  async (req, res, next) => {
    try {
      const { token, password } = req.body;
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

      const user = await User.findOne({
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: { $gt: new Date() },
      }).select('+resetPasswordTokenHash +resetPasswordExpiresAt');

      if (!user) {
        return res.status(400).json({ message: 'Invalid or expired reset token' });
      }

      user.password = password;
      user.resetPasswordTokenHash = undefined;
      user.resetPasswordExpiresAt = undefined;
      await user.save();

      return res.status(200).json({
        message: 'Password reset successful. You can now sign in.',
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
