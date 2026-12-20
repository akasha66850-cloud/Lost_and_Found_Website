const { body } = require('express-validator');
const { stripHtml } = require('./validate');

const registerValidator = [
  body('name')
    .isString()
    .withMessage('Name must be a string')
    .trim()
    .customSanitizer(stripHtml)
    .isLength({ min: 2, max: 50 })
    .withMessage('Name must be between 2 and 50 characters'),
  body('email')
    .isString()
    .withMessage('Email must be a string')
    .trim()
    .isEmail()
    .withMessage('Please enter a valid email address')
    .normalizeEmail(),
  body('password')
    .isString()
    .withMessage('Password must be a string')
    .isLength({ min: 15, max: 64 })
    .withMessage('Password must be between 15 and 64 characters')
    .matches(/^(?=.*[A-Za-z])(?=.*\d)/)
    .withMessage('Password must contain at least one letter and one number'),
];

const loginValidator = [
  body('email')
    .isString()
    .withMessage('Invalid email or password')
    .trim()
    .isEmail()
    .withMessage('Invalid email or password')
    .normalizeEmail(),
  body('password')
    .isString()
    .withMessage('Invalid email or password')
    .notEmpty()
    .withMessage('Invalid email or password'),
];

const forgotPasswordValidator = [
  body('email')
    .isString()
    .withMessage('Please enter a valid email address')
    .trim()
    .isEmail()
    .withMessage('Please enter a valid email address')
    .normalizeEmail(),
];

const resetPasswordValidator = [
  body('token')
    .isString()
    .withMessage('Reset token is required')
    .trim()
    .notEmpty()
    .withMessage('Reset token is required'),
  body('password')
    .isString()
    .withMessage('Password must be a string')
    .isLength({ min: 15, max: 64 })
    .withMessage('Password must be between 15 and 64 characters')
    .matches(/^(?=.*[A-Za-z])(?=.*\d)/)
    .withMessage('Password must contain at least one letter and one number'),
];

module.exports = {
  registerValidator,
  loginValidator,
  forgotPasswordValidator,
  resetPasswordValidator,
};
