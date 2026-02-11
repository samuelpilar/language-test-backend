/**
 * Query Builder utility
 * Helps build dynamic SQL queries with filters in a clean, reusable way
 */

/**
 * Creates a query builder for constructing dynamic SQL queries
 * Handles parameter counting and filter concatenation automatically
 *
 * @param {string} baseQuery - The base SQL query (can include WHERE 1=1)
 * @returns {Object} Query builder with chainable methods
 *
 * @example
 * const qb = createQueryBuilder('SELECT * FROM users WHERE 1=1');
 * qb.addFilter('role', role, 'role = $');
 * qb.addFilter('active', active, 'is_active = $');
 * const { query, params } = qb.build(' ORDER BY created_at DESC');
 */
function createQueryBuilder(baseQuery) {
    let query = baseQuery;
    const params = [];
    let paramCount = 1;

    return {
        /**
         * Adds a filter condition if the value is truthy
         *
         * @param {any} value - The value to check and add as parameter
         * @param {string} condition - SQL condition with $ placeholder for param number
         *                            e.g., 'language = $' becomes 'language = $1'
         * @returns {Object} this - For method chaining
         */
        addFilter(value, condition) {
            if (value !== undefined && value !== null && value !== '') {
                query += ` AND ${condition.replace('$', `$${paramCount}`)}`;
                params.push(value);
                paramCount++;
            }
            return this;
        },

        /**
         * Adds a boolean filter (handles string 'true'/'false' conversion)
         *
         * @param {any} value - The value to check
         * @param {string} condition - SQL condition with $ placeholder
         * @returns {Object} this - For method chaining
         */
        addBooleanFilter(value, condition) {
            if (value !== undefined && value !== null && value !== '') {
                const boolValue = value === 'true' || value === true;
                query += ` AND ${condition.replace('$', `$${paramCount}`)}`;
                params.push(boolValue);
                paramCount++;
            }
            return this;
        },

        /**
         * Builds the final query with optional suffix (ORDER BY, LIMIT, etc.)
         *
         * @param {string} suffix - Optional SQL to append (e.g., 'ORDER BY id DESC')
         * @returns {Object} { query: string, params: array }
         */
        build(suffix = '') {
            return {
                query: query + suffix,
                params
            };
        },

        /**
         * Gets current parameter count (useful for complex queries)
         * @returns {number} Current parameter count
         */
        getParamCount() {
            return paramCount;
        }
    };
}

module.exports = { createQueryBuilder };
