const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const {
    SUPPORTED_LANGUAGES,
    QUESTIONS_PER_SECTION,
    TEST_TIME_LIMIT_SECONDS,
    MAX_INTEGRITY_FLAGS
} = require('../config/constants');
const { asyncHandler, calculateLevel, safeParseInt } = require('../utils/helpers');

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Fetches random questions from a specific table
 * @param {string} table - Table name (grammar_questions, reading_questions, etc.)
 * @param {string} language - Language code (french, german)
 * @param {number} limit - Number of questions to fetch
 * @param {string} type - Question type label for the response
 */
async function fetchQuestions(table, language, limit, type) {
    const result = await db.query(
        `SELECT * FROM ${table}
         WHERE language = $1 AND is_active = true
         ORDER BY RANDOM() LIMIT $2`,
        [language, limit]
    );
    return result.rows.map(q => ({ ...q, type }));
}

/**
 * Formats a question for the API response
 * Removes internal fields and structures data for frontend consumption
 */
function formatQuestionForResponse(question) {
    const formatted = {
        id: question.id,
        type: question.type,
        level: question.level,
        question: question.question_text,
        options: [question.option_a, question.option_b, question.option_c, question.option_d]
    };

    // Add type-specific fields
    if (question.type === 'reading') {
        formatted.passage = question.passage_text;
        formatted.passageTitle = question.passage_title;
    }

    if (question.type === 'listening') {
        formatted.audioPath = question.audio_file_path;
        formatted.maxPlays = question.max_plays;
    }

    return formatted;
}

// ============================================================================
// Routes
// ============================================================================

/**
 * POST /api/tests/start
 * Starts a new test attempt for the authenticated user
 */
router.post('/start', authenticateToken, asyncHandler(async (req, res) => {
    const { language } = req.body;
    const userId = req.user.userId;

    // Validate language
    if (!SUPPORTED_LANGUAGES.includes(language)) {
        return res.status(400).json({
            error: `Idioma no válido. Opciones: ${SUPPORTED_LANGUAGES.join(', ')}`
        });
    }

    // Fetch questions in parallel for better performance
    const [grammarQuestions, readingQuestions, listeningQuestions] = await Promise.all([
        fetchQuestions('grammar_questions', language, QUESTIONS_PER_SECTION.grammar, 'grammar'),
        fetchQuestions('reading_questions', language, QUESTIONS_PER_SECTION.reading, 'reading'),
        fetchQuestions('listening_questions', language, QUESTIONS_PER_SECTION.listening, 'listening')
    ]);

    const questions = [...grammarQuestions, ...readingQuestions, ...listeningQuestions];

    // Create test attempt record
    const result = await db.query(
        `INSERT INTO test_attempts
         (user_id, student_name, language, total_questions, time_limit_seconds,
          started_at, correct_answers, incorrect_answers, score_percentage, level_achieved, time_used_seconds)
         VALUES ($1, $2, $3, $4, $5, NOW(), 0, 0, 0, 'A1', 0)
         RETURNING id`,
        [userId, req.user.fullName, language, questions.length, TEST_TIME_LIMIT_SECONDS]
    );

    res.json({
        testId: result.rows[0].id,
        questions: questions.map(formatQuestionForResponse),
        timeLimit: TEST_TIME_LIMIT_SECONDS
    });
}));

/**
 * POST /api/tests/flag
 * Records an integrity violation flag during a test
 */
router.post('/flag', authenticateToken, asyncHandler(async (req, res) => {
    const { testId, flagType, description, questionNumber } = req.body;

    // Record the flag
    await db.query(
        `INSERT INTO integrity_flags (test_attempt_id, flag_type, description, question_number)
         VALUES ($1, $2, $3, $4)`,
        [testId, flagType, description, questionNumber]
    );

    // Increment flag counter and get new count
    const result = await db.query(
        `UPDATE test_attempts
         SET flag_count = flag_count + 1
         WHERE id = $1
         RETURNING flag_count`,
        [testId]
    );

    const flagCount = result.rows[0].flag_count;
    const maxFlags = safeParseInt(process.env.MAX_FLAG_COUNT, MAX_INTEGRITY_FLAGS);

    // Check if test should be cancelled
    let cancelled = false;
    if (flagCount >= maxFlags) {
        await db.query(
            `UPDATE test_attempts
             SET is_cancelled = true,
                 cancellation_reason = $1,
                 completed_at = NOW()
             WHERE id = $2`,
            [`Exceso de flags de integridad (${flagCount})`, testId]
        );
        cancelled = true;
    }

    res.json({
        flagCount,
        cancelled,
        message: cancelled ? 'Test anulado por exceso de flags' : 'Flag registrado'
    });
}));

/**
 * POST /api/tests/answer
 * Saves a user's answer to a question
 */
router.post('/answer', authenticateToken, asyncHandler(async (req, res) => {
    const {
        testId,
        questionId,
        questionType,
        questionLevel,
        selectedOption,
        correctOption,
        timeSpent
    } = req.body;

    const isCorrect = selectedOption === correctOption;

    await db.query(
        `INSERT INTO test_answers
         (test_attempt_id, question_id, question_type, question_level,
          selected_option, correct_option, is_correct, time_spent_seconds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [testId, questionId, questionType, questionLevel, selectedOption, correctOption, isCorrect, timeSpent]
    );

    res.json({ success: true });
}));

/**
 * POST /api/tests/complete
 * Finalizes a test and calculates the results
 */
router.post('/complete', authenticateToken, asyncHandler(async (req, res) => {
    const { testId, timeUsed } = req.body;

    // Calculate results from answers
    const answersResult = await db.query(
        `SELECT
            COUNT(*) as total,
            SUM(CASE WHEN is_correct THEN 1 ELSE 0 END) as correct
         FROM test_answers
         WHERE test_attempt_id = $1`,
        [testId]
    );

    const total = safeParseInt(answersResult.rows[0].total, 0);
    const correct = safeParseInt(answersResult.rows[0].correct, 0);
    const incorrect = total - correct;
    const percentage = total > 0 ? ((correct / total) * 100).toFixed(2) : 0;
    const level = calculateLevel(parseFloat(percentage));

    // Update test attempt with results
    await db.query(
        `UPDATE test_attempts
         SET correct_answers = $1,
             incorrect_answers = $2,
             score_percentage = $3,
             level_achieved = $4,
             time_used_seconds = $5,
             completed_at = NOW()
         WHERE id = $6`,
        [correct, incorrect, percentage, level, timeUsed, testId]
    );

    // Fetch complete test result
    const testResult = await db.query(
        'SELECT * FROM test_attempts WHERE id = $1',
        [testId]
    );

    res.json({
        success: true,
        results: testResult.rows[0]
    });
}));

/**
 * GET /api/tests/:testId
 * Gets the status of a specific test (only for the owner)
 */
router.get('/:testId', authenticateToken, asyncHandler(async (req, res) => {
    const { testId } = req.params;

    const result = await db.query(
        'SELECT * FROM test_attempts WHERE id = $1 AND user_id = $2',
        [testId, req.user.userId]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Test no encontrado' });
    }

    res.json(result.rows[0]);
}));

module.exports = router;
