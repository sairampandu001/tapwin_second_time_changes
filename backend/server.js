require('dotenv').config();
require('express-async-errors');

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const cors       = require('cors');
const helmet     = require('helmet');
const compression = require('compression');
const rateLimit  = require('express-rate-limit');
const cron       = require('node-cron');

const { getRedis, getSubscriber } = require('./config/redis');
const { setupSocketHandlers }     = require('./socket/gameSocket');
const logger = require('./config/logger');

// Routes
const authRoutes    = require('./routes/auth');
const gameRoutes    = require('./routes/games');
const quizRoutes    = require('./routes/quiz');
const walletRoutes  = require('./routes/wallet');
const paymentRoutes = require('./routes/payment');
const adminRoutes   = require('./routes/admin');
const userRoutes    = require('./routes/users');

const app    = express();
const server = http.createServer(app);

// ── Socket.io with Redis adapter (FIX 2) ────────────────────────────
const io = new Server(server, {
  cors: {
    origin:      process.env.FRONTEND_URL || 'http://localhost:3000',
    methods:     ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout:  60000,
  pingInterval: 25000,
  transports:   ['websocket', 'polling'],
  adapter:      undefined, // set below after Redis connects
});

// Connect Redis adapter for multi-instance Socket.io
(async () => {
  try {
    const pub = getRedis();
    const sub = getSubscriber();
    await pub.connect();
    await sub.connect();
    io.adapter(createAdapter(pub, sub));
    logger.info('✅ Socket.io Redis adapter connected');
  } catch (err) {
    logger.warn('⚠️  Redis adapter failed, running single-instance Socket.io:', err.message);
    // Graceful degradation — app still works, just can't scale horizontally
  }
})();

// ── Security ─────────────────────────────────────────────────────────
app.set('trust proxy', 1); // trust Nginx
app.use(helmet({ contentSecurityPolicy: false }));
app.use(compression());
app.use(cors({
  origin:         process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials:    true,
  methods:        ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ── Rate limiting ─────────────────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max:      500,
  message:  { error: 'Too many requests' },
  standardHeaders: true,
  legacyHeaders:   false,
  skip: (req) => req.ip === '127.0.0.1', // don't limit internal health checks
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max:      20,
  message:  { error: 'Too many auth attempts' },
});

// FIX 6: strict payment rate limit
const paymentLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max:      10,
  message:  { error: 'Too many payment requests. Try again later.' },
});

app.use('/api/',         globalLimiter);
app.use('/api/auth/',    authLimiter);
app.use('/api/payment/', paymentLimiter);

// ── Make io available to routes ───────────────────────────────────────
app.set('io', io);

// ── Routes ────────────────────────────────────────────────────────────
app.use('/api/auth',    authRoutes);
app.use('/api/games',   gameRoutes);
app.use('/api/quiz',    quizRoutes);
app.use('/api/wallet',  walletRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/admin',   adminRoutes);
app.use('/api/users',   userRoutes);

// Health check — used by load balancer
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', ts: new Date().toISOString(), version: '2.0.0' });
});

// ── Socket.io ─────────────────────────────────────────────────────────
setupSocketHandlers(io);

// ── Cron jobs ─────────────────────────────────────────────────────────
// Clean expired OTPs every 10 minutes
cron.schedule('*/10 * * * *', async () => {
  try {
    const { query } = require('./config/db');
    await query('DELETE FROM otps WHERE expires_at < NOW() OR verified = TRUE');
    logger.info('[cron] Expired OTPs cleaned');
  } catch (err) {
    logger.error('[cron] OTP cleanup error:', err.message);
  }
});

// ── Global error handler ──────────────────────────────────────────────
app.use((err, req, res, next) => {
  logger.error(`Unhandled error: ${err.message}`, { stack: err.stack, url: req.url });

  if (err.name === 'ValidationError') return res.status(400).json({ error: err.message });
  if (err.name === 'UnauthorizedError') return res.status(401).json({ error: 'Unauthorized' });
  if (err.code === '23505') return res.status(409).json({ error: 'Duplicate entry' }); // PG unique violation

  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// ── Start ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  logger.info(`🚀 TapWin v2 server on port ${PORT}`);
  logger.info(`📡 Socket.io ready`);
  logger.info(`🌍 Env: ${process.env.NODE_ENV || 'development'}`);
});

process.on('SIGTERM', () => {
  logger.info('SIGTERM — graceful shutdown');
  server.close(() => { logger.info('Server closed'); process.exit(0); });
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection:', reason);
});

module.exports = { app, io };
