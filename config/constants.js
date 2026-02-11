/**
 * Application constants
 * Centralized configuration values to avoid magic numbers throughout the code
 */

// Supported languages for tests
const SUPPORTED_LANGUAGES = ['french', 'german'];

// Number of questions per test section
const QUESTIONS_PER_SECTION = {
    grammar: 10,
    reading: 5,
    listening: 5
};

// Test time limit in seconds (50 minutes)
const TEST_TIME_LIMIT_SECONDS = 3000;

// Maximum integrity flags before test cancellation
const MAX_INTEGRITY_FLAGS = 3;

// CEFR level thresholds (minimum percentage required for each level)
// Ordered from highest to lowest for easy iteration
const LEVEL_THRESHOLDS = [
    { level: 'C2', minScore: 90 },
    { level: 'C1', minScore: 80 },
    { level: 'B2', minScore: 70 },
    { level: 'B1', minScore: 60 },
    { level: 'A2', minScore: 50 },
    { level: 'A1', minScore: 0 }  // Default/minimum level
];

// Valid integrity flag types
const FLAG_TYPES = [
    'tab_switch',
    'window_blur',
    'copy_paste',
    'right_click',
    'devtools_open'
];

// JWT default expiration
const JWT_DEFAULT_EXPIRY = '24h';

// Bcrypt salt rounds
const BCRYPT_SALT_ROUNDS = 10;

module.exports = {
    SUPPORTED_LANGUAGES,
    QUESTIONS_PER_SECTION,
    TEST_TIME_LIMIT_SECONDS,
    MAX_INTEGRITY_FLAGS,
    LEVEL_THRESHOLDS,
    FLAG_TYPES,
    JWT_DEFAULT_EXPIRY,
    BCRYPT_SALT_ROUNDS
};
