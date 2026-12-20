const notFoundHandler = (req, res) => {
  res.status(404).json({ message: 'Route not found' });
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Body size limit exceeded (express.json limit)
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({ message: 'Request payload too large' });
  }

  // Malformed JSON body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON payload' });
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ message: messages.join(', ') });
  }

  // Mongoose invalid ObjectId / cast error
  if (err.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid ID format' });
  }

  // MongoDB duplicate key
  if (err.code === 11000) {
    return res.status(409).json({ message: 'Duplicate value already exists' });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  // Multer errors
  if (err.name === 'MulterError') {
    const msg =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Image size must be 2 MB or less'
        : err.message || 'Invalid image upload';
    return res.status(400).json({ message: msg });
  }

  // Operational errors (AppError or explicit statusCode < 500)
  if (err.isOperational || (err.statusCode && err.statusCode < 500)) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  console.error('Unhandled server error:', err);
  const message =
    process.env.NODE_ENV === 'production'
      ? 'Something went wrong'
      : err.message || 'Something went wrong';

  return res.status(err.statusCode || 500).json({ message });
};

module.exports = { notFoundHandler, errorHandler };
