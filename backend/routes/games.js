const express = require('express');
const router  = express.Router();
const { query, withTransaction } = require('../config/db');
const { cache }   = require('../config/redis');
const { authenticate } = require('../middleware/auth');

const PLATFORM_FEE_PERCENT = 15; // FIX: was 2% — now 15% (covers Razorpay 2% + GST + server + margin)

// GET /api/games
router.get('/', async (req, res) => {
  const cacheKey = 'games:active';
  const cached   = await cache.get(cacheKey);
  if (cached) return res.json(cached);

  const result = await query(`
    SELECT g.*,
      COUNT(gp.id)::int AS participant_count,
      u.name AS created_by_name
    FROM games g
    LEFT JOIN game_participants gp ON g.id = gp.game_id AND gp.payment_status = 'PAID'
    LEFT JOIN users u ON g.created_by = u.id
    WHERE g.status IN ('WAITING','PAYMENT','LIVE')
    GROUP BY g.id, u.name
    ORDER BY g.created_at DESC
  `);

  await cache.set(cacheKey, result.rows, 10); // cache 10 s
  res.json(result.rows);
});

// GET /api/games/live-stats
router.get('/live-stats', async (req, res) => {
  const cached = await cache.get('stats:live');
  if (cached) return res.json(cached);

  const stats = await query(`
    SELECT
      (SELECT COUNT(*) FROM users)::int                                                    AS total_users,
      (SELECT COUNT(*) FROM games WHERE status = 'LIVE')::int                             AS live_games,
      (SELECT COALESCE(SUM(total_winnings),0) FROM users)                                  AS total_winnings_paid,
      (SELECT COUNT(*) FROM game_participants
         WHERE payment_status = 'PAID' AND joined_at > NOW() - INTERVAL '24 hours')::int  AS players_today
  `);

  await cache.set('stats:live', stats.rows[0], 30);
  res.json(stats.rows[0]);
});

// GET /api/games/:id
router.get('/:id', async (req, res) => {
  const result = await query(`
    SELECT g.*, COUNT(gp.id)::int AS participant_count
    FROM games g
    LEFT JOIN game_participants gp ON g.id = gp.game_id AND gp.payment_status = 'PAID'
    WHERE g.id = $1
    GROUP BY g.id
  `, [req.params.id]);

  if (!result.rows[0]) return res.status(404).json({ error: 'Game not found' });
  res.json(result.rows[0]);
});

// POST /api/games/:id/join   — FIX 3: full idempotency + double-spend guard
router.post('/:id/join', authenticate, async (req, res) => {
  const gameId = req.params.id;
  const userId = req.user.id;

  // Idempotency key: one join attempt per user per game per 60 s
  const idempotencyKey = `join:${userId}:${gameId}`;
  const { exists, value: existingRes } = await cache.setIdempotencyKey(idempotencyKey, { pending: true }, 60);
  if (exists && existingRes?.success) {
    return res.json({ ...existingRes, idempotent: true });
  }

  try {
    await withTransaction(async (client) => {
      // Row-level lock on game
      const gameResult = await client.query(
        'SELECT * FROM games WHERE id = $1 FOR UPDATE', [gameId]
      );
      const game = gameResult.rows[0];
      if (!game) throw Object.assign(new Error('Game not found'), { status: 404 });
      if (!['WAITING', 'PAYMENT'].includes(game.status))
        throw Object.assign(new Error('Game not accepting players'), { status: 400 });
      if (game.current_players >= game.max_players)
        throw Object.assign(new Error('Game is full'), { status: 400 });

      // Unique-constraint check (also enforced in DB schema)
      const existing = await client.query(
        'SELECT id FROM game_participants WHERE game_id = $1 AND user_id = $2', [gameId, userId]
      );
      if (existing.rows[0]) throw Object.assign(new Error('Already joined this game'), { status: 400 });

      // Row-level lock on user wallet
      const userResult = await client.query(
        'SELECT wallet_balance FROM users WHERE id = $1 FOR UPDATE', [userId]
      );
      const balance = parseFloat(userResult.rows[0].wallet_balance);
      const fee     = parseFloat(game.entry_fee);
      if (balance < fee) throw Object.assign(new Error('Insufficient wallet balance'), { status: 400 });

      // FIX 6: platform fee = 15%
      const platformCut = fee * (PLATFORM_FEE_PERCENT / 100);
      const netToPool   = fee - platformCut;

      // Atomic deduct
      await client.query('UPDATE users SET wallet_balance = wallet_balance - $1 WHERE id = $2', [fee, userId]);

      // Add to prize pool and player count
      await client.query(
        'UPDATE games SET prize_pool = prize_pool + $1, current_players = current_players + 1 WHERE id = $2',
        [netToPool, gameId]
      );

      await client.query(
        'INSERT INTO game_participants (game_id, user_id, payment_status) VALUES ($1, $2, $3)',
        [gameId, userId, 'PAID']
      );

      // Two transaction records: entry + platform fee
      await client.query(
        'INSERT INTO transactions (user_id, type, amount, status, reference_id, note) VALUES ($1,$2,$3,$4,$5,$6)',
        [userId, 'GAME_ENTRY', fee, 'SUCCESS', gameId, `Entry fee for game ${game.title}`]
      );
      await client.query(
        'INSERT INTO transactions (user_id, type, amount, status, reference_id, note) VALUES ($1,$2,$3,$4,$5,$6)',
        [userId, 'PLATFORM_FEE', platformCut, 'SUCCESS', gameId, `Platform fee (${PLATFORM_FEE_PERCENT}%)`]
      );

      // Invalidate games cache
      await cache.del('games:active');

      const response = { success: true, message: 'Joined successfully', entry_fee: fee, net_to_pool: netToPool };
      // Store success in idempotency key so duplicate calls return same result
      await cache.setIdempotencyKey(idempotencyKey, response, 60);

      res.json(response);
    });
  } catch (err) {
    await cache.del(`idempotent:${idempotencyKey}`); // clear so user can retry
    const status = err.status || 500;
    res.status(status).json({ error: err.message });
  }
});

// GET /api/games/:id/leaderboard — uses Redis sorted set when game is LIVE, DB when ENDED
router.get('/:id/leaderboard', async (req, res) => {
  const { id: gameId } = req.params;

  // Try Redis live leaderboard first
  const liveBoard = await cache.getLeaderboard(gameId, 100);
  if (liveBoard.length > 0) {
    // Enrich with user names from cache or DB
    const userIds = liveBoard.map(e => e.userId);
    const users   = await query(
      'SELECT id, name, phone FROM users WHERE id = ANY($1)', [userIds]
    );
    const userMap = {};
    users.rows.forEach(u => { userMap[u.id] = u; });

    return res.json(liveBoard.map(e => ({
      rank:       e.rank,
      score:      Math.floor(e.compositeScore / 1_000_000_000),
      time_taken: -(e.compositeScore % 1_000_000_000 - Math.floor(e.compositeScore / 1_000_000_000) * 1_000_000_000),
      name:       userMap[e.userId]?.name || 'Player',
      userId:     e.userId,
    })));
  }

  // Fall back to DB (post-game)
  const result = await query(`
    SELECT gp.rank, gp.score, gp.time_taken, gp.winnings, u.name, u.phone
    FROM game_participants gp
    JOIN users u ON gp.user_id = u.id
    WHERE gp.game_id = $1 AND gp.payment_status = 'PAID'
    ORDER BY gp.rank ASC NULLS LAST, gp.score DESC, gp.time_taken ASC
    LIMIT 100
  `, [gameId]);

  res.json(result.rows);
});

// GET /api/games/:id/my-result
router.get('/:id/my-result', authenticate, async (req, res) => {
  const participantResult = await query(`
    SELECT gp.*, g.title, g.prize_pool, g.entry_fee,
      (SELECT COUNT(*) FROM game_participants WHERE game_id = $1 AND payment_status = 'PAID')::int AS total_players
    FROM game_participants gp
    JOIN games g ON gp.game_id = g.id
    WHERE gp.game_id = $1 AND gp.user_id = $2
  `, [req.params.id, req.user.id]);

  if (!participantResult.rows[0]) return res.status(404).json({ error: 'Not a participant' });

  const submissionsResult = await query(`
    SELECT s.*, q.question_text, q.correct_option
    FROM submissions s
    JOIN questions q ON s.question_id = q.id
    WHERE s.game_id = $1 AND s.user_id = $2
  `, [req.params.id, req.user.id]);

  res.json({ participant: participantResult.rows[0], submissions: submissionsResult.rows });
});

module.exports = router;
