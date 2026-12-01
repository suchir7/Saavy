/**
 * Savvy — PostgreSQL Connection Pool (Supabase / Local Postgres)
 * Supports DATABASE_URL (recommended for Supabase Supavisor Pooler) or DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME.
 */
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

let pool = null;

function getVerifiedConnectionString(connectionUrl, isLocal) {
  const sslMode = connectionUrl.searchParams.get('sslmode')?.toLowerCase();
  const sslFlag = connectionUrl.searchParams.get('ssl')?.toLowerCase();
  const customCertParams = ['sslcert', 'sslkey', 'sslrootcert'];

  if (!isLocal && sslMode && !['require', 'verify-full'].includes(sslMode)) {
    throw new Error('Remote DATABASE_URL must use sslmode=require or sslmode=verify-full');
  }
  if (!isLocal && sslFlag && !['true', '1'].includes(sslFlag)) {
    throw new Error('Remote DATABASE_URL cannot disable SSL');
  }
  if (customCertParams.some(param => connectionUrl.searchParams.has(param))) {
    throw new Error('TLS certificate query parameters are unsupported; configure TLS with DB_SSL instead');
  }

  for (const param of ['sslmode', 'ssl', 'sslnegotiation', 'uselibpqcompat']) {
    connectionUrl.searchParams.delete(param);
  }
  return connectionUrl.toString();
}

function buildPoolConfig() {
  const connectionString = process.env.DATABASE_URL;
  const host = process.env.DB_HOST || 'localhost';
  const connectionUrl = connectionString ? new URL(connectionString) : null;
  const databaseHost = connectionUrl ? connectionUrl.hostname : host;
  const normalizedHost = databaseHost.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(normalizedHost);

  if (process.env.DB_SSL === 'false' && !isLocal) {
    throw new Error('DB_SSL=false is only allowed for local PostgreSQL connections');
  }
  const verifiedConnectionString = connectionUrl
    ? getVerifiedConnectionString(connectionUrl, isLocal)
    : null;

  let ssl = false;
  if (process.env.DB_SSL === 'true') {
    ssl = { rejectUnauthorized: true };
  } else if (!isLocal) {
    // Supabase and managed cloud Postgres require SSL
    ssl = { rejectUnauthorized: true };
  }
  if (process.env.DB_SSL_CA_PATH) {
    if (ssl === false) {
      throw new Error('DB_SSL_CA_PATH requires an SSL-enabled database connection');
    }
    ssl.ca = fs.readFileSync(path.resolve(process.env.DB_SSL_CA_PATH), 'utf8');
  }

  if (connectionString) {
    return {
      connectionString: verifiedConnectionString,
      ssl,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    };
  }

  return {
    host,
    port:     parseInt(process.env.DB_PORT || '5432', 10),
    user:     process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'postgres',
    ssl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };
}

function getPool() {
  if (!pool) {
    pool = new Pool(buildPoolConfig());
    pool.on('error', (err) => logger.error(`Unexpected PG pool error: ${err.message}`));
  }
  return pool;
}

/**
 * Convert `?` placeholders (outside single-quoted strings) into `$1, $2, ...` for node-postgres.
 */
function toPgSql(sql) {
  let idx = 0;
  let out = '';
  let inQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inQuote = !inQuote;
      out += ch;
    } else if (ch === '?' && !inQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

async function testConnection() {
  const client = await getPool().connect();
  try {
    await client.query('SELECT 1');
    const target = process.env.DATABASE_URL
      ? 'Supabase/PostgreSQL (DATABASE_URL)'
      : `${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || 'postgres'}`;
    logger.info(`✅ PostgreSQL connected → ${target}`);
  } finally {
    client.release();
  }
}

async function query(sql, params = []) {
  try {
    const res = await getPool().query(toPgSql(sql), params);
    return res.rows;
  } catch (err) {
    logger.error(`DB Error: ${err.message}  SQL: ${sql.slice(0, 120)}`);
    throw err;
  }
}

async function transaction(callback) {
  const client = await getPool().connect();
  const txConn = {
    execute: (sql, params = []) => client.query(toPgSql(sql), params),
    query:   (sql, params = []) => client.query(toPgSql(sql), params).then((r) => [r.rows]),
  };
  await client.query('BEGIN');
  try {
    const result = await callback(txConn);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  pool: { getConnection: () => getPool().connect(), raw: getPool },
  query,
  transaction,
  testConnection,
  toPgSql,
};
