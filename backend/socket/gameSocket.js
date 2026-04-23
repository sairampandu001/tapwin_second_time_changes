const jwt     = require('jsonwebtoken');
const { query } = require('../config/db');
const { cache } = require('../config/redis');
const logger    = require('../config/logger');

const setupSocketHandlers = (io) => {

  /* ── Auth middleware ─────────────────────────────────────────── */
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (token) {
        const decoded = jwt.verify(token, process.env.JWT_SECRET, {
          issuer: 'tapwin', audience: 'tapwin-app',
        });
        const revoked = await cache.isTokenRevoked(decoded.userId, decoded.iat);
        if (!revoked) {
          const result = await query(
            'SELECT id, name, phone FROM users WHERE id = $1 AND is_blocked = FALSE',
            [decoded.userId]
          );
          if (result.rows[0]) socket.user = result.rows[0];
        }
      }
    } catch { /* anonymous connection — allowed for lobby */ }
    next();
  });

  /* ── Connection ──────────────────────────────────────────────── */
  io.on('connection', (socket) => {
    logger.info(`Socket connected: ${socket.id} | User: ${socket.user?.id || 'anon'}`);

    /* join game room */
    socket.on('join_game', async (gameId) => {
      if (!socket.user) return socket.emit('error', { message: 'Auth required to join game room' });

      const check = await query(
        "SELECT id FROM game_participants WHERE game_id=$1 AND user_id=$2 AND payment_status='PAID'",
        [gameId, socket.user.id]
      ).catch(() => ({ rows: [] }));

      if (!check.rows[0]) return socket.emit('error', { message: 'Not a paid participant' });

      socket.join(`game:${gameId}`);

      /* broadcast updated player count */
      const roomSize = (await io.in(`game:${gameId}`).fetchSockets()).length;
      io.to(`game:${gameId}`).emit('player_count', { count: roomSize, gameId });

      logger.info(`User ${socket.user.id} joined game:${gameId}`);
    });

    socket.on('leave_game', (gameId) => {
      socket.leave(`game:${gameId}`);
    });

    /* anti-cheat: tab hidden during quiz */
    socket.on('tab_hidden', async ({ gameId }) => {
      if (!socket.user) return;
      logger.warn(`TAB_HIDDEN game=${gameId} user=${socket.user.id}`);
      // Increment flag counter — admin can review
      await query(
        `UPDATE game_participants
         SET tab_warnings = COALESCE(tab_warnings, 0) + 1
         WHERE game_id = $1 AND user_id = $2`,
        [gameId, socket.user.id]
      ).catch(() => {}); // column may not exist yet — safe fail

      socket.emit('warning', {
        message: 'Tab switching detected and logged. Repeated violations may lead to disqualification.',
      });
    });

    /* latency ping */
    socket.on('ping', () => socket.emit('pong', { ts: Date.now() }));

    socket.on('disconnect', (reason) => {
      logger.info(`Socket disconnected: ${socket.id} reason=${reason}`);
    });

    socket.on('error', (err) => {
      logger.error(`Socket error ${socket.id}:`, err.message);
    });
  });

  /* ── Broadcast live platform stats every 30 s ────────────────── */
  setInterval(async () => {
    try {
      const stats = await query(`
        SELECT
          (SELECT COUNT(*)::int FROM users)             AS total_users,
          (SELECT COUNT(*)::int FROM games WHERE status='LIVE') AS live_games,
          (SELECT COALESCE(SUM(total_winnings),0) FROM users)   AS total_winnings_paid
      `);
      io.emit('live_stats', stats.rows[0]);
    } catch (err) {
      logger.error('[socket] live_stats broadcast error:', err.message);
    }
  }, 30_000);
};

module.exports = { setupSocketHandlers };
