/**
 * Database configuration and connection pool
 * Manages PostgreSQL connections with proper lifecycle handling
 */

const { Pool } = require('pg');
require('dotenv').config();

// Create the connection pool
// Supports both DATABASE_URL (cloud services) and individual env vars (local)
const poolConfig = process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },  // Required for Supabase/Railway/Render
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
    }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || 5432,
        database: process.env.DB_NAME || 'language_test_db',
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD,
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 2000,
    };

const pool = new Pool(poolConfig);

// Log successful connections (only first connection to avoid spam)
let hasConnected = false;
pool.on('connect', () => {
    if (!hasConnected) {
        console.log('Connected to PostgreSQL database');
        hasConnected = true;
    }
});

// Handle pool errors (e.g., connection lost)
pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL error:', err);
    // Don't exit immediately - let the app try to recover
    // Only exit if this is a fatal connection error during startup
});

/**
 * Tests the database connection
 * Call this at startup to fail fast if DB is unavailable
 *
 * @returns {Promise<boolean>} True if connection successful
 */
async function testConnection() {
    try {
        const client = await pool.connect();
        await client.query('SELECT 1');
        client.release();
        return true;
    } catch (error) {
        console.error('Database connection test failed:', error.message);
        return false;
    }
}

/**
 * Gracefully closes all pool connections
 * Call this when shutting down the server
 */
async function closePool() {
    try {
        await pool.end();
        console.log('Database pool closed');
    } catch (error) {
        console.error('Error closing database pool:', error);
    }
}

module.exports = {
    // Shorthand for running a query
    query: (text, params) => pool.query(text, params),

    // Direct pool access for transactions or advanced usage
    pool,

    // Lifecycle functions
    testConnection,
    closePool
};
