const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const Module = require('node:module');

function mockModule(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const mocked = new Module(resolved);
  mocked.filename = resolved;
  mocked.loaded = true;
  mocked.exports = exports;
  require.cache[resolved] = mocked;
}

let poolOptions;
class MockPool {
  constructor(options) {
    poolOptions = options;
  }
  on() {}
}

mockModule('pg', { Pool: MockPool });
mockModule('../src/utils/logger', { info() {}, warn() {}, error() {}, debug() {} });

process.env.DATABASE_URL = 'postgresql://test:test@db.example.com:5432/postgres?sslmode=require';
process.env.DB_SSL = 'true';
process.env.DB_SSL_CA_PATH = __filename;

const db = require('../src/models/db');

test('remote database connections retain certificate verification and load the configured CA', () => {
  db.pool.raw();
  assert.equal(poolOptions.ssl.rejectUnauthorized, true);
  assert.equal(poolOptions.ssl.ca, fs.readFileSync(__filename, 'utf8'));
  assert.equal(new URL(poolOptions.connectionString).searchParams.has('sslmode'), false);
});
