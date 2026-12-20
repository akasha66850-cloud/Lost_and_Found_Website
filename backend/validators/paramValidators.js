const { param } = require('express-validator');
const mongoose = require('mongoose');

const validateObjectId = (paramName = 'id') => [
  param(paramName)
    .custom((value) => mongoose.isValidObjectId(value))
    .withMessage(`Invalid ${paramName}`),
];

module.exports = { validateObjectId };
