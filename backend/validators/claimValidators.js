const { body } = require('express-validator');
const { stripHtml } = require('./validate');

const createClaimValidator = [
  body('kind')
    .isString()
    .withMessage('Claim kind is required')
    .trim()
    .isIn(['ownership', 'found_report'])
    .withMessage('Kind must be ownership or found_report'),
  body('answer')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Answer must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ max: 300 })
    .withMessage('Answer cannot exceed 300 characters'),
  body('details')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Details must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ max: 500 })
    .withMessage('Details cannot exceed 500 characters'),
];

const responseNoteValidator = [
  body('responseNote')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Response note must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ max: 300 })
    .withMessage('Response note cannot exceed 300 characters'),
];

const failReasonValidator = [
  body('reason')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Reason must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ max: 300 })
    .withMessage('Reason cannot exceed 300 characters'),
];

module.exports = {
  createClaimValidator,
  responseNoteValidator,
  failReasonValidator,
};
