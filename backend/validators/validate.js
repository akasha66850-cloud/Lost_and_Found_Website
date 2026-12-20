const { validationResult } = require('express-validator');

// Strip HTML tags instead of HTML-encoding so React does not double-escape on render
const stripHtml = (value) =>
  typeof value === 'string' ? value.replace(/<[^>]*>/g, '') : value;

const validate = (req, res, next) => {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const errors = result.array();
    return res.status(400).json({
      message: errors[0].msg,
      errors,
    });
  }
  next();
};

module.exports = { validate, stripHtml };
