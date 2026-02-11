const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { body } = require('express-validator');
const db = require('../config/database');
const { BCRYPT_SALT_ROUNDS, JWT_DEFAULT_EXPIRY } = require('../config/constants');
const { asyncHandler, validateRequest } = require('../utils/helpers');
const { authenticateToken } = require('../middleware/auth');

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Generates a JWT token for a user
 * Centralizes token creation to ensure consistency
 */
function generateToken(user) {
    return jwt.sign(
        {
            userId: user.id,
            email: user.email,
            role: user.role,
            fullName: user.full_name
        },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || JWT_DEFAULT_EXPIRY }
    );
}

/**
 * Formats user data for API response
 * Ensures consistent user object structure across endpoints
 */
function formatUserResponse(user) {
    return {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role
    };
}

// ============================================================================
// Validation Rules
// ============================================================================

const registerValidation = [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 6 }),
    body('fullName').trim().notEmpty()
];

const loginValidation = [
    body('email').isEmail().normalizeEmail(),
    body('password').notEmpty()
];

// ============================================================================
// Routes
// ============================================================================

/**
 * POST /api/auth/register
 * Creates a new user account
 */
router.post('/register', registerValidation, validateRequest, asyncHandler(async (req, res) => {
    const { email, password, fullName } = req.body;

    // Check if user already exists
    const existingUser = await db.query(
        'SELECT id FROM users WHERE email = $1',
        [email]
    );

    if (existingUser.rows.length > 0) {
        return res.status(400).json({ error: 'El email ya está registrado' });
    }

    // Hash password and create user
    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

    const result = await db.query(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, 'student')
         RETURNING id, email, full_name, role`,
        [email, passwordHash, fullName]
    );

    const user = result.rows[0];
    const token = generateToken(user);

    res.status(201).json({
        message: 'Usuario registrado exitosamente',
        user: formatUserResponse(user),
        token
    });
}));

/**
 * POST /api/auth/login
 * Authenticates user and returns JWT token
 */
router.post('/login', loginValidation, validateRequest, asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // Find user by email
    const result = await db.query(
        'SELECT * FROM users WHERE email = $1',
        [email]
    );

    if (result.rows.length === 0) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const user = result.rows[0];

    // Verify password
    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const token = generateToken(user);

    res.json({
        message: 'Login exitoso',
        user: formatUserResponse(user),
        token
    });
}));

/**
 * GET /api/auth/verify
 * Verifies if a token is valid and returns user data
 * Uses the same middleware as protected routes for consistency
 */
router.get('/verify', authenticateToken, (req, res) => {
    // If we reach here, token is valid (middleware passed)
    res.json({ valid: true, user: req.user });
});

module.exports = router;
