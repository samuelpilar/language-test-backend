/**
 * Shared helper functions
 * Reduces code duplication across routes
 */

const { validationResult } = require('express-validator');
const { LEVEL_THRESHOLDS } = require('../config/constants');

/**
 * Wraps an async route handler to catch errors automatically
 * Eliminates repetitive try-catch blocks in every route
 *
 * @param {Function} fn - Async route handler function
 * @returns {Function} Express middleware that catches errors
 */
function asyncHandler(fn) {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}

/**
 * Validates request using express-validator rules
 * Returns validation errors if any, otherwise null
 *
 * @param {Request} req - Express request object
 * @returns {Object|null} Validation errors object or null if valid
 */
function getValidationErrors(req) {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return { errors: errors.array() };
    }
    return null;
}

/**
 * Middleware to check validation and return 400 if invalid
 * Use after express-validator checks in route chain
 */
function validateRequest(req, res, next) {
    const errors = getValidationErrors(req);
    if (errors) {
        return res.status(400).json(errors);
    }
    next();
}

/**
 * Determines CEFR level based on test score percentage
 *
 * @param {number} percentage - Score percentage (0-100)
 * @returns {string} CEFR level (A1-C2)
 */
function calculateLevel(percentage) {
    for (const threshold of LEVEL_THRESHOLDS) {
        if (percentage >= threshold.minScore) {
            return threshold.level;
        }
    }
    return 'A1'; // Fallback (shouldn't reach here)
}

/**
 * Safely parses an integer with a default fallback
 *
 * @param {any} value - Value to parse
 * @param {number} defaultValue - Default if parsing fails
 * @returns {number} Parsed integer or default
 */
function safeParseInt(value, defaultValue = 0) {
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? defaultValue : parsed;
}

/**
 * Escapes a value for safe CSV output
 * Handles commas, quotes, and newlines
 *
 * @param {any} value - Value to escape
 * @returns {string} CSV-safe string
 */
function escapeCsvValue(value) {
    if (value === null || value === undefined) {
        return '';
    }
    const str = String(value);
    // If contains comma, quote, or newline, wrap in quotes and escape internal quotes
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

/**
 * Builds a CSV row from an array of values
 *
 * @param {Array} values - Array of values for the row
 * @returns {string} CSV row string
 */
function buildCsvRow(values) {
    return values.map(escapeCsvValue).join(',');
}

module.exports = {
    asyncHandler,
    getValidationErrors,
    validateRequest,
    calculateLevel,
    safeParseInt,
    escapeCsvValue,
    buildCsvRow
};
