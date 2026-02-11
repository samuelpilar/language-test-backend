const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateAdmin } = require('../middleware/auth');
const { asyncHandler } = require('../utils/helpers');
const { createQueryBuilder } = require('../utils/queryBuilder');

// ============================================================================
// Routes
// ============================================================================

/**
 * GET /api/questions/grammar
 * Retrieves grammar questions with optional filters
 * Admin only
 */
router.get('/grammar', authenticateAdmin, asyncHandler(async (req, res) => {
    const qb = createQueryBuilder('SELECT * FROM grammar_questions WHERE 1=1');

    qb.addFilter(req.query.language, 'language = $');
    qb.addFilter(req.query.level, 'level = $');

    const { query, params } = qb.build(' ORDER BY level, id');

    const result = await db.query(query, params);
    res.json(result.rows);
}));

/**
 * POST /api/questions/grammar
 * Creates a new grammar question
 * Admin only
 */
router.post('/grammar', authenticateAdmin, asyncHandler(async (req, res) => {
    const {
        id,
        language,
        level,
        question_text,
        option_a,
        option_b,
        option_c,
        option_d,
        correct_option,
        explanation,
        topic
    } = req.body;

    const result = await db.query(
        `INSERT INTO grammar_questions
         (id, language, level, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, topic)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [id, language, level, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, topic]
    );

    res.status(201).json(result.rows[0]);
}));

/**
 * GET /api/questions/reading
 * Retrieves reading questions with optional filters
 * Admin only
 */
router.get('/reading', authenticateAdmin, asyncHandler(async (req, res) => {
    const qb = createQueryBuilder('SELECT * FROM reading_questions WHERE 1=1');

    qb.addFilter(req.query.language, 'language = $');
    qb.addFilter(req.query.level, 'level = $');

    const { query, params } = qb.build(' ORDER BY level, id');

    const result = await db.query(query, params);
    res.json(result.rows);
}));

/**
 * GET /api/questions/listening
 * Retrieves listening questions with optional filters
 * Admin only
 */
router.get('/listening', authenticateAdmin, asyncHandler(async (req, res) => {
    const qb = createQueryBuilder('SELECT * FROM listening_questions WHERE 1=1');

    qb.addFilter(req.query.language, 'language = $');
    qb.addFilter(req.query.level, 'level = $');

    const { query, params } = qb.build(' ORDER BY level, id');

    const result = await db.query(query, params);
    res.json(result.rows);
}));

module.exports = router;
