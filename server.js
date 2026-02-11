/**
 * Language Test Application - Main Server
 * Express server with security middleware and API routes
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const db = require('./config/database');
const { validateJwtConfig } = require('./middleware/auth');

// ============================================================================
// Configuration Validation
// ============================================================================

// Validate required configuration before starting
validateJwtConfig();

// ============================================================================
// Express App Setup
// ============================================================================

const app = express();
const PORT = process.env.PORT || 5000;

// Security middleware
app.use(helmet());
app.use(cors({
    origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
    credentials: true
}));

// Rate limiting - 100 requests per 15 minutes per IP
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: { error: 'Demasiadas solicitudes. Intente de nuevo más tarde.' }
});
app.use('/api/', limiter);

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging (simple format for development)
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
});

// ============================================================================
// API Routes
// ============================================================================

app.use('/api/auth', require('./routes/auth'));
app.use('/api/tests', require('./routes/tests'));
app.use('/api/questions', require('./routes/questions'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/results', require('./routes/results'));

// ============================================================================
// Health Check & Error Handling
// ============================================================================

// Health check endpoint (useful for monitoring and load balancers)
app.get('/health', async (req, res) => {
    const dbHealthy = await db.testConnection();
    res.status(dbHealthy ? 200 : 503).json({
        status: dbHealthy ? 'OK' : 'DEGRADED',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        database: dbHealthy ? 'connected' : 'disconnected'
    });
});

// Global error handler
app.use((err, req, res, next) => {
    console.error('Error:', err.message);

    // Don't leak error details in production
    const isDev = process.env.NODE_ENV === 'development';

    res.status(err.status || 500).json({
        error: err.message || 'Error interno del servidor',
        ...(isDev && { stack: err.stack })
    });
});

// 404 handler (must be last)
app.use((req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});

// ============================================================================
// Server Startup & Shutdown
// ============================================================================

async function startServer() {
    // Test database connection before accepting requests
    const dbConnected = await db.testConnection();
    if (!dbConnected) {
        console.error('Failed to connect to database. Exiting...');
        process.exit(1);
    }

    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
        console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    });
}

// Graceful shutdown handler
function setupGracefulShutdown() {
    const shutdown = async (signal) => {
        console.log(`\n${signal} received. Shutting down gracefully...`);
        await db.closePool();
        process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

// Start the server
setupGracefulShutdown();
startServer();

module.exports = app;
