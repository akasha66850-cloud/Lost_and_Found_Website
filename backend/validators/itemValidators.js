const { body } = require('express-validator');
const { stripHtml } = require('./validate');

const itemBodyValidator = [
  body('itemName')
    .isString()
    .withMessage('Item name is required')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ min: 1, max: 100 })
    .withMessage('Item name must be between 1 and 100 characters'),
  body('description')
    .isString()
    .withMessage('Description is required')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ min: 1, max: 1000 })
    .withMessage('Description must be between 1 and 1000 characters'),
  body('type')
    .isString()
    .withMessage('Type is required')
    .trim()
    .isIn(['Lost', 'Found'])
    .withMessage('Type must be Lost or Found'),
  body('location')
    .isString()
    .withMessage('Location is required')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ min: 1, max: 100 })
    .withMessage('Location must be between 1 and 100 characters'),
  body('date')
    .isString()
    .withMessage('Date is required')
    .trim()
    .isISO8601()
    .withMessage('Please provide a valid date')
    .custom((value) => {
      const parsed = new Date(value);
      if (parsed.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
        throw new Error('Date cannot be in the far future');
      }
      return true;
    }),
  body('contactInfo')
    .isString()
    .withMessage('Contact info is required')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ min: 1, max: 100 })
    .withMessage('Contact info must be between 1 and 100 characters'),
  body('verificationQuestion')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Verification question must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ max: 200 })
    .withMessage('Verification question cannot exceed 200 characters'),
  body('verificationAnswer')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Verification answer must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ max: 200 })
    .withMessage('Verification answer cannot exceed 200 characters'),
  body('handoverPoint')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Handover point must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ max: 100 })
    .withMessage('Handover point cannot exceed 100 characters'),
];

module.exports = { itemBodyValidator };
