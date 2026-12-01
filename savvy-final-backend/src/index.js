/**
 * Savvy Backend — Entry Point
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const express  = require('express');
const cors     = require('cors');
const helmet   = require('helmet');
const morgan   = require('morgan');
const rateLimit = require('express-rate-limit');
const logger   = require('./utils/logger');

const app  = express();
const PORT = parseInt(process.env.PORT || '3000');
const allowedOrigins = (process.env.CORS_ORIGINS || process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again later.' },
});

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    const developmentWildcard = process.env.NODE_ENV !== 'production' && allowedOrigins.length === 0;
    callback(null, !origin || allowedOrigins.includes(origin) || developmentWildcard);
  },
  credentials: false,
}));
app.use(morgan('dev', { stream: { write: msg => logger.http(msg.trim()) } }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 500, standardHeaders: true, legacyHeaders: false }));

// ─── Health checks ────────────────────────────────────────────────────────────
app.use('/health', require('./routes/health'));

// ─── Routes ───────────────────────────────────────────────────────────────────
const API = '/api/v1';
app.use(`${API}/auth`,      authRateLimit, require('./routes/auth'));
app.use(`${API}/user`,      require('./routes/user'));
app.use(`${API}/order`,     require('./routes/order'));
app.use(`${API}/pantry`,    require('./routes/pantry'));
app.use(`${API}/recipe`,    require('./routes/recipe'));
app.use(`${API}/household`, require('./routes/household'));
app.use(`${API}/dineout`,   require('./routes/dineout'));
app.use(`${API}/offer`,     require('./routes/offer'));
app.use(`${API}/alert`,     require('./routes/alert'));
app.use(`${API}/ai`,        require('./routes/ai'));
app.use(`${API}/swiggy`,    require('./routes/swiggy'));

// ─── 404 ──────────────────────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Not found', path: req.originalUrl }));

// ─── Error handler ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  logger.error(`Error: ${err.message}`);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

// ─── Boot ─────────────────────────────────────────────────────────────────────
async function boot() {
  // 1. Validate required env vars
  const hasDbUrl = !!process.env.DATABASE_URL;
  const hasDbParts = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'].every(k => !!process.env[k]);
  const missing = [];
  if (!hasDbUrl && !hasDbParts) missing.push('DATABASE_URL (or DB_HOST, DB_USER, DB_PASSWORD, DB_NAME)');
  if (!process.env.JWT_SECRET) missing.push('JWT_SECRET');
  if (missing.length) {
    logger.error(`Missing required env vars: ${missing.join(', ')}`);
    logger.error('Make sure your .env file exists and is filled in.');
    process.exit(1);
  }

  // 2. Run database migration (creates all tables if they don't exist)
  try {
    const { migrate } = require('./models/migrate');
    await migrate();
  } catch (err) {
    logger.error(`❌ Database setup failed: ${err.message}`);
    logger.error('');
    logger.error('  Check DATABASE_URL (Supabase Session/Transaction Pooler) or DB_HOST/DB_USER/DB_PASSWORD in your .env file.');
    process.exit(1);
  }

  // 3. Test DB connection
  try {
    const { testConnection } = require('./models/db');
    await testConnection();
  } catch (err) {
    logger.error(`❌ DB connection test failed: ${err.message}`);
    process.exit(1);
  }

  // 4. Start cron jobs
  if (process.env.NODE_ENV !== 'test') {
    try {
      const { startCronJobs } = require('./jobs');
      startCronJobs();
      logger.info('✅ Cron jobs started');
    } catch (err) {
      logger.warn(`⚠️  Cron jobs failed to start: ${err.message}`);
      // Non-fatal — app still works without background jobs
    }
  }

  // 5. Start HTTP server
  app.listen(PORT, () => {
    logger.info('');
    logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    logger.info(`🚀  Savvy backend running on port ${PORT}`);
    logger.info(`    Local:   http://localhost:${PORT}`);
    logger.info(`    Health:  http://localhost:${PORT}/health`);
    logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  });
}

process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection:', reason));
process.on('uncaughtException',  (err)    => { logger.error('Uncaught exception:', err); process.exit(1); });

boot();
