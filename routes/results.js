const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/helpers');

// ============================================================================
// Public Routes (No Authentication Required)
// ============================================================================

/**
 * POST /api/results/save
 * Saves test results from anonymous frontend test
 * This is a public endpoint - no authentication required
 */
router.post('/save', asyncHandler(async (req, res) => {
    const {
        studentName,
        dni,
        language,
        totalQuestions,
        correctAnswers,
        incorrectAnswers,
        scorePercentage,
        levelAchieved,
        timeLimitSeconds,
        timeUsedSeconds,
        axisResults
    } = req.body;

    // Validate required fields
    if (!studentName || !language || !levelAchieved) {
        return res.status(400).json({ error: 'Datos incompletos' });
    }

    // Start a transaction
    const client = await db.pool.connect();

    try {
        await client.query('BEGIN');

        // Insert the test attempt (without user_id for anonymous tests)
        const startedAt = new Date(Date.now() - (timeUsedSeconds * 1000));
        const testResult = await client.query(
            `INSERT INTO test_attempts (
                user_id, student_name, language, test_date,
                total_questions, correct_answers, incorrect_answers,
                score_percentage, level_achieved,
                time_limit_seconds, time_used_seconds,
                started_at, completed_at, flag_count, is_cancelled
            ) VALUES (
                NULL, $1, $2, NOW(),
                $3, $4, $5, $6, $7, $8, $9,
                $10, NOW(), 0, false
            ) RETURNING id`,
            [
                studentName, language, totalQuestions, correctAnswers,
                incorrectAnswers, scorePercentage, levelAchieved,
                timeLimitSeconds, timeUsedSeconds, startedAt
            ]
        );

        const testAttemptId = testResult.rows[0].id;

        // Insert individual answers if provided
        if (axisResults && Array.isArray(axisResults)) {
            for (const axis of axisResults) {
                if (axis.answers && Array.isArray(axis.answers)) {
                    for (const answer of axis.answers) {
                        await client.query(
                            `INSERT INTO test_answers (
                                test_attempt_id, question_id, question_type,
                                question_level, selected_option, correct_option,
                                is_correct
                            ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                            [
                                testAttemptId,
                                answer.questionId || 'unknown',
                                axis.axis,
                                answer.level || axis.level,
                                answer.selected,
                                answer.correctOption,
                                answer.correct
                            ]
                        );
                    }
                }
            }
        }

        await client.query('COMMIT');

        res.status(201).json({
            success: true,
            testId: testAttemptId,
            message: 'Resultados guardados exitosamente'
        });

    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}));

// ============================================================================
// Authenticated Routes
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
