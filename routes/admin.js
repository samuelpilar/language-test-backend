const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateAdmin } = require('../middleware/auth');
const { asyncHandler, buildCsvRow } = require('../utils/helpers');
const { createQueryBuilder } = require('../utils/queryBuilder');

// All routes require admin authentication
router.use(authenticateAdmin);

// ============================================================================
// Constants
// ============================================================================

// CSV column headers and their corresponding data fields
const CSV_COLUMNS = [
    { header: 'ID', field: 'id' },
    { header: 'Nombre Estudiante', field: 'student_name' },
    { header: 'Idioma', field: 'language' },
    { header: 'Fecha', field: 'test_date' },
    { header: 'Correctas', field: 'correct_answers' },
    { header: 'Incorrectas', field: 'incorrect_answers' },
    { header: 'Total', field: 'total_questions' },
    { header: 'Porcentaje', field: 'score_percentage' },
    { header: 'Nivel', field: 'level_achieved' },
    { header: 'Tiempo (seg)', field: 'time_used_seconds' },
    { header: 'Flags', field: 'flag_count' },
    { header: 'Anulado', field: 'is_cancelled' },
    { header: 'Razón', field: 'cancellation_reason' },
    { header: 'Email', field: 'email' }
];

// ============================================================================
// Routes
// ============================================================================

/**
 * GET /api/admin/test-results
 * Retrieves all test results with optional filters
 */
router.get('/test-results', asyncHandler(async (req, res) => {
    const qb = createQueryBuilder(`
        SELECT
            ta.*,
            u.email as user_email,
            COUNT(if.id) as total_flags_detail
        FROM test_attempts ta
        LEFT JOIN users u ON ta.user_id = u.id
        LEFT JOIN integrity_flags if ON ta.id = if.test_attempt_id
        WHERE 1=1
    `);

    qb.addFilter(req.query.language, 'ta.language = $');
    qb.addFilter(req.query.startDate, 'ta.test_date >= $');
    qb.addFilter(req.query.endDate, 'ta.test_date <= $');
    qb.addBooleanFilter(req.query.cancelled, 'ta.is_cancelled = $');

    const { query, params } = qb.build(' GROUP BY ta.id, u.email ORDER BY ta.test_date DESC');

    const result = await db.query(query, params);
    res.json(result.rows);
}));

/**
 * GET /api/admin/test-results/:testId
 * Retrieves detailed information about a specific test
 */
router.get('/test-results/:testId', asyncHandler(async (req, res) => {
    const { testId } = req.params;

    // Run all queries in parallel for better performance
    const [testInfo, answers, flags] = await Promise.all([
        db.query(
            `SELECT ta.*, u.email as user_email
             FROM test_attempts ta
             LEFT JOIN users u ON ta.user_id = u.id
             WHERE ta.id = $1`,
            [testId]
        ),
        db.query(
            'SELECT * FROM test_answers WHERE test_attempt_id = $1 ORDER BY answered_at',
            [testId]
        ),
        db.query(
            'SELECT * FROM integrity_flags WHERE test_attempt_id = $1 ORDER BY flagged_at',
            [testId]
        )
    ]);

    if (testInfo.rows.length === 0) {
        return res.status(404).json({ error: 'Test no encontrado' });
    }

    res.json({
        test: testInfo.rows[0],
        answers: answers.rows,
        flags: flags.rows
    });
}));

/**
 * GET /api/admin/statistics
 * Retrieves system-wide statistics about tests
 */
router.get('/statistics', asyncHandler(async (req, res) => {
    // Run all statistics queries in parallel
    const [testsByLanguage, avgLevelByLanguage, cancelledTests, avgFlags, testsPerDay] = await Promise.all([
        // Tests per language
        db.query(`
            SELECT language, COUNT(*) as total
            FROM test_attempts
            GROUP BY language
        `),

        // Average score and most common level by language
        db.query(`
            SELECT
                language,
                AVG(score_percentage) as avg_score,
                MODE() WITHIN GROUP (ORDER BY level_achieved) as most_common_level
            FROM test_attempts
            WHERE is_cancelled = false
            GROUP BY language
        `),

        // Total cancelled tests
        db.query(`
            SELECT COUNT(*) as total
            FROM test_attempts
            WHERE is_cancelled = true
        `),

        // Average flags per test
        db.query(`
            SELECT AVG(flag_count) as avg_flags
            FROM test_attempts
        `),

        // Tests per day (last 30 days)
        db.query(`
            SELECT
                DATE(test_date) as date,
                COUNT(*) as count
            FROM test_attempts
            WHERE test_date >= NOW() - INTERVAL '30 days'
            GROUP BY DATE(test_date)
            ORDER BY date DESC
        `)
    ]);

    res.json({
        testsByLanguage: testsByLanguage.rows,
        avgLevelByLanguage: avgLevelByLanguage.rows,
        cancelledTests: cancelledTests.rows[0],
        avgFlags: avgFlags.rows[0],
        testsPerDay: testsPerDay.rows
    });
}));

/**
 * GET /api/admin/integrity-report
 * Retrieves the integrity report view
 */
router.get('/integrity-report', asyncHandler(async (req, res) => {
    const result = await db.query(
        'SELECT * FROM integrity_report ORDER BY test_date DESC'
    );
    res.json(result.rows);
}));

/**
 * POST /api/admin/cancel-test/:testId
 * Manually cancels a test
 */
router.post('/cancel-test/:testId', asyncHandler(async (req, res) => {
    const { testId } = req.params;
    const { reason } = req.body;

    await db.query(
        `UPDATE test_attempts
         SET is_cancelled = true,
             cancellation_reason = $1
         WHERE id = $2`,
        [reason || 'Anulado manualmente por administrador', testId]
    );

    res.json({ success: true, message: 'Test anulado correctamente' });
}));

/**
 * GET /api/admin/export/csv
 * Exports test results as a CSV file
 */
router.get('/export/csv', asyncHandler(async (req, res) => {
    const qb = createQueryBuilder(`
        SELECT
            ta.id, ta.student_name, ta.language, ta.test_date,
            ta.correct_answers, ta.incorrect_answers, ta.total_questions,
            ta.score_percentage, ta.level_achieved, ta.time_used_seconds,
            ta.flag_count, ta.is_cancelled, ta.cancellation_reason,
            u.email
        FROM test_attempts ta
        LEFT JOIN users u ON ta.user_id = u.id
        WHERE 1=1
    `);

    qb.addFilter(req.query.language, 'ta.language = $');
    qb.addFilter(req.query.startDate, 'ta.test_date >= $');
    qb.addFilter(req.query.endDate, 'ta.test_date <= $');

    const { query, params } = qb.build(' ORDER BY ta.test_date DESC');
    const result = await db.query(query, params);

    // Build CSV with proper escaping
    const headerRow = buildCsvRow(CSV_COLUMNS.map(col => col.header));
    const dataRows = result.rows.map(row =>
        buildCsvRow(CSV_COLUMNS.map(col => row[col.field]))
    );

    const csv = [headerRow, ...dataRows].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=test-results.csv');
    res.send(csv);
}));

module.exports = router;
