
import "dotenv/config";
import mysql from "mysql2/promise";

// ============================================================================
// 1. DATABASE POOL
//
// Set DB_NAME and DB_PASSWORD on EC2 before starting Node/PM2.
// DB_NAME is the schema name shown in Workbench.
//
// One shared pool serves all requests. Each request borrows a connection
// and releases it afterward. Do not end the pool after each insert.
// ============================================================================
// ============================================================================
// 1. DATABASE POOL
// Configure database connection through environment variables.
// Compatible with Oracle HeatWave, AWS Aurora and standard MySQL.
// ============================================================================

if (!process.env.DB_NAME || !process.env.DB_PASSWORD) {
    throw new Error(
        "Set DB_NAME and DB_PASSWORD before starting index.js."
    );
}

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: 3306,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    connectTimeout: 5000
});

export default pool;