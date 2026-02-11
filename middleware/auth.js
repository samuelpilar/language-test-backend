/**
 * Authentication middleware
 * Handles JWT token verification and role-based authorization
 */

const jwt = require('jsonwebtoken');

/**
 * Validates that JWT_SECRET is configured
 * Called once at startup to fail fast if misconfigured
 */
function validateJwtConfig() {
    if (!process.env.JWT_SECRET) {
        console.error('FATAL: JWT_SECRET environment variable is not set');
        process.exit(1);
    }
}

/**
 * Extracts Bearer token from Authorization header
 *
 * @param {Request} req - Express request object
 * @returns {string|null} Token string or null if not found
 */
function extractToken(req) {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return null;
    }
    return authHeader.split(' ')[1];
}

/**
 * Middleware to authenticate JWT tokens
 * Adds decoded user data to req.user if valid
 *
 * Usage: router.get('/protected', authenticateToken, handler)
 */
function authenticateToken(req, res, next) {
    const token = extractToken(req);

    if (!token) {
        return res.status(401).json({ error: 'Token no proporcionado' });
    }

    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
        if (err) {
            // Provide more specific error messages
            const message = err.name === 'TokenExpiredError'
                ? 'Token expirado'
                : 'Token inválido';
            return res.status(403).json({ error: message });
        }

        req.user = decoded;
        next();
    });
}

/**
 * Middleware to require admin role
 * Must be used after authenticateToken or includes it
 *
 * Usage: router.get('/admin-only', authenticateAdmin, handler)
 */
function authenticateAdmin(req, res, next) {
    // First authenticate the token
    authenticateToken(req, res, () => {
        // Then check for admin role
        if (req.user.role !== 'admin') {
            return res.status(403).json({
                error: 'Acceso denegado. Se requieren permisos de administrador.'
            });
        }
        next();
    });
}

/**
 * Optional middleware - authenticates if token present, continues otherwise
 * Useful for routes that behave differently for logged-in users
 *
 * Usage: router.get('/public', optionalAuth, handler)
 */
function optionalAuth(req, res, next) {
    const token = extractToken(req);

    if (!token) {
        // No token provided - continue without user
        return next();
    }

    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
        if (!err) {
            req.user = decoded;
        }
        // Continue regardless of verification result
        next();
    });
}

module.exports = {
    validateJwtConfig,
    authenticateToken,
    authenticateAdmin,
    optionalAuth
};
