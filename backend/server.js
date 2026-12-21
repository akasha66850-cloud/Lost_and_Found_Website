require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoSanitize = require('express-mongo-sanitize');
const mongoose = require('mongoose');

const AppError = require('./utils/AppError');
const { generalLimiter } = require('./middleware/rateLimiters');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { expireOverdueClaims } = require('./utils/claimExpiry');
const { validateMailConfig } = require('./services/mailer');

// Fail fast on missing or weak production configuration
if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
  console.error('FATAL: MONGO_URI and JWT_SECRET must be set in environment');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32) {
  console.error('FATAL: JWT_SECRET must be at least 32 characters in production');
  process.exit(1);
}

const authRoutes = require('./routes/auth');
const itemRoutes = require('./routes/items');
const claimRoutes = require('./routes/claims');
const userRoutes = require('./routes/users');
const dashboardRoutes = require('./routes/dashboard');

validateMailConfig();

const app = express();

// Trust first proxy (e.g. Render) so rate limiters see real client IP
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ── Security & Logging Middleware ───────────────────────────────────────────
app.use(helmet());
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

const envOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const allowedOrigins = new Set(envOrigins);
const isDevLocalOrigin = (origin) =>
  process.env.NODE_ENV !== 'production' &&
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin) || isDevLocalOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new AppError('Not allowed by CORS', 403));
    },
  })
);

app.use(express.json({ limit: '10kb' }));
app.use(mongoSanitize());

// Lazy cached MongoDB connection for both local server and Vercel serverless
let dbConnectPromise = null;
const connectDB = async () => {
  if (mongoose.connection.readyState === 1) return;
  if (!dbConnectPromise) {
    dbConnectPromise = mongoose
      .connect(process.env.MONGO_URI, {
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      })
      .catch((err) => {
        dbConnectPromise = null;
        throw err;
      });
  }
  await dbConnectPromise;
};

app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

// ── Routes ──────────────────────────────────────────────────────────────────
app.use('/api', generalLimiter);
app.use('/api', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/users', userRoutes);
app.use('/api/dashboard', dashboardRoutes);

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ message: 'Lost & Found API is running' });
});

// ── 404 & Centralized Error Handler ──────────────────────────────────────────
app.use('/api', notFoundHandler);
app.use(errorHandler);

// ── MongoDB connection ────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
  process.exit(1);
});

if (require.main === module) {
  connectDB()
    .then(() => {
      console.log('==> MongoDB connected successfully!');
      const sweepInterval = setInterval(() => {
        expireOverdueClaims().catch((err) => console.error('Expiry sweep error:', err.message));
      }, 30 * 60 * 1000);
      sweepInterval.unref();

      app.listen(PORT, '0.0.0.0', () => {
        console.log(`==> Server running on port ${PORT}`);
      });
    })
    .catch((err) => {
      console.error('==> MongoDB connection FAILED:', err.message);
      process.exit(1);
    });
}

module.exports = app;
