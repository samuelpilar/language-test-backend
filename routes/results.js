const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/helpers');

// ============================================================================
// Routes
// ============================================================================

/**
 * GET /api/results/my-tests
 * Retrieves all tests for the authenticated user
 */
router.get('/my-tests', authenticateToken, asyncHandler(async (req, res) => {
    const result = await db.query(
        `SELECT
            id, language, test_date, score_percentage,
            level_achieved, correct_answers, incorrect_answers,
            total_questions, time_used_seconds, flag_count,
            is_cancelled, cancellation_reason
         FROM test_attempts
         WHERE user_id = $1
         ORDER BY test_date DESC`,
        [req.user.userId]
    );

    res.json(result.rows);
}));

/**
 * GET /api/results/my-tests/:testId
 * Retrieves detailed information about a specific test (user must own it)
 */
router.get('/my-tests/:testId', authenticateToken, asyncHandler(async (req, res) => {
    const { testId } = req.params;

    // Verify the test belongs to this user
    const testInfo = await db.query(
        'SELECT * FROM test_attempts WHERE id = $1 AND user_id = $2',
        [testId, req.user.userId]
    );

    if (testInfo.rows.length === 0) {
        return res.status(404).json({ error: 'Test no encontrado' });
    }

    // Get answers for this test
    const answers = await db.query(
        `SELECT
            question_id, question_type, question_level,
            selected_option, correct_option, is_correct,
            time_spent_seconds
         FROM test_answers
         WHERE test_attempt_id = $1
         ORDER BY answered_at`,
        [testId]
    );

    res.json({
        test: testInfo.rows[0],
        answers: answers.rows
    });
}));

/**
 * GET /api/results/my-statistics
 * Retrieves personal statistics for the authenticated user
 */
router.get('/my-statistics', authenticateToken, asyncHandler(async (req, res) => {
    const userId = req.user.userId;

    // Run all statistics queries in parallel for better performance
    const [totalTests, avgScore, bestLevels, completionRate, progress] = await Promise.all([
        // Total number of tests
        db.query(
            'SELECT COUNT(*) as total FROM test_attempts WHERE user_id = $1',
            [userId]
        ),

        // Average score (excluding cancelled tests)
        db.query(
            'SELECT AVG(score_percentage) as avg FROM test_attempts WHERE user_id = $1 AND is_cancelled = false',
            [userId]
        ),

        // Best level achieved per language
        db.query(
            `SELECT
                language,
                MAX(score_percentage) as best_score,
                (
                    SELECT level_achieved
                    FROM test_attempts
                    WHERE user_id = $1 AND language = ta.language
                    ORDER BY score_percentage DESC
                    LIMIT 1
                ) as best_level
             FROM test_attempts ta
             WHERE user_id = $1 AND is_cancelled = false
             GROUP BY language`,
            [userId]
        ),

        // Completion rate (completed vs cancelled)
        db.query(
            `SELECT
                COUNT(CASE WHEN is_cancelled = false THEN 1 END) as completed,
                COUNT(CASE WHEN is_cancelled = true THEN 1 END) as cancelled
             FROM test_attempts
             WHERE user_id = $1`,
            [userId]
        ),

        // Progress over time
        db.query(
            `SELECT
                language,
                test_date,
                score_percentage,
                level_achieved
             FROM test_attempts
             WHERE user_id = $1 AND is_cancelled = false
             ORDER BY test_date ASC`,
            [userId]
        )
    ]);

    res.json({
        totalTests: parseInt(totalTests.rows[0].total) || 0,
        avgScore: parseFloat(avgScore.rows[0].avg || 0).toFixed(2),
        bestLevels: bestLevels.rows,
        completionRate: completionRate.rows[0],
        progress: progress.rows
    });
}));

module.exports = router;
