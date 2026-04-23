const express = require('express');
const router  = express.Router();
const { body, validationResult } = require('express-validator');
const { query, withTransaction } = require('../config/db');
const { cache }   = require('../config/redis');
const { authenticate, requireAdmin } = require('../middleware/auth');
const logger = require('../config/logger');

router.use(authenticate, requireAdmin);

// GET /api/admin/dashboard
router.get('/dashboard', async (req, res) => {
  const stats = await query(`
    SELECT
      (SELECT COUNT(*)::int FROM users)                                                       AS total_users,
      (SELECT COUNT(*)::int FROM users WHERE created_at > NOW() - INTERVAL '24 hours')        AS new_users_today,
      (SELECT COUNT(*)::int FROM games)                                                        AS total_games,
      (SELECT COUNT(*)::int FROM games WHERE status = 'LIVE')                                  AS live_games,
      (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE type='DEPOSIT' AND status='SUCCESS') AS total_deposits,
      (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE type='WITHDRAWAL' AND status='SUCCESS') AS total_withdrawals,
      (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE type='PLATFORM_FEE' AND status='SUCCESS') AS platform_revenue,
      (SELECT COUNT(*)::int FROM withdrawal_requests WHERE status='PENDING')                   AS pending_withdrawals,
      (SELECT COUNT(*)::int FROM questions WHERE is_active=TRUE)                               AS active_questions
  `);
  res.json(stats.rows[0]);
});

// GET /api/admin/users
router.get('/users', async (req, res) => {
  const { page = 1, limit = 50, search } = req.query;
  const offset = (parseInt(page) - 1) * parseInt(limit);
  let where = '';
  const params = [parseInt(limit), offset];
  if (search) {
    where = `WHERE phone ILIKE $3 OR name ILIKE $3`;
    params.push(`%${search}%`);
  }
  const result = await query(
    `SELECT id, phone, name, email, wallet_balance, total_games, total_wins,
            total_winnings, is_blocked, is_admin, kyc_verified, created_at
     FROM users ${where} ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    params
  );
  res.json(result.rows);
});

// PATCH /api/admin/users/:id/block
router.patch('/users/:id/block', async (req, res) => {
  if (req.params.id === req.user.id) return res.status(400).json({ error: 'Cannot block yourself' });
  const { blocked } = req.body;
  await query('UPDATE users SET is_blocked = $1 WHERE id = $2', [blocked, req.params.id]);
  if (blocked) {
    await cache.revokeAllUserTokens(req.params.id);
    logger.info(`Admin ${req.user.id} blocked user ${req.params.id}`);
  }
  res.json({ success: true });
});

// PATCH /api/admin/users/:id/kyc
router.patch('/users/:id/kyc', [
  body('kyc_verified').isBoolean(),
  body('pan_number').optional().matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/).withMessage('Invalid PAN'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const { kyc_verified, pan_number } = req.body;
  await query(
    'UPDATE users SET kyc_verified = $1, pan_number = $2 WHERE id = $3',
    [kyc_verified, pan_number || null, req.params.id]
  );
  logger.info(`Admin ${req.user.id} set KYC=${kyc_verified} for user ${req.params.id}`);
  res.json({ success: true });
});

// GET /api/admin/withdrawals — FIX 4: withdrawal approval queue
router.get('/withdrawals', async (req, res) => {
  const { status = 'PENDING' } = req.query;
  const result = await query(`
    SELECT wr.*, u.name, u.phone, u.kyc_verified, u.pan_number
    FROM withdrawal_requests wr
    JOIN users u ON wr.user_id = u.id
    WHERE wr.status = $1
    ORDER BY wr.created_at ASC
    LIMIT 100
  `, [status]);
  res.json(result.rows);
});

// PATCH /api/admin/withdrawals/:id/approve
router.patch('/withdrawals/:id/approve', async (req, res) => {
  const { admin_note } = req.body;
  await withTransaction(async (client) => {
    const wr = await client.query(
      'SELECT * FROM withdrawal_requests WHERE id = $1 AND status = $2 FOR UPDATE',
      [req.params.id, 'PENDING']
    );
    if (!wr.rows[0]) throw Object.assign(new Error('Withdrawal not found or already processed'), { status: 404 });

    await client.query(
      `UPDATE withdrawal_requests SET status='APPROVED', admin_note=$1, processed_at=NOW() WHERE id=$2`,
      [admin_note || 'Approved', req.params.id]
    );
    await client.query(
      `UPDATE transactions SET status='SUCCESS', updated_at=NOW() WHERE id=$1`,
      [wr.rows[0].transaction_id]
    );
    // In production: trigger Razorpay Payout API here
    logger.info(`Admin ${req.user.id} approved withdrawal ${req.params.id} ₹${wr.rows[0].amount}`);
    res.json({ success: true, message: 'Withdrawal approved. Process UPI transfer via Razorpay Payout API.' });
  });
});

// PATCH /api/admin/withdrawals/:id/reject
router.patch('/withdrawals/:id/reject', async (req, res) => {
  const { admin_note } = req.body;
  await withTransaction(async (client) => {
    const wr = await client.query(
      'SELECT * FROM withdrawal_requests WHERE id = $1 AND status = $2 FOR UPDATE',
      [req.params.id, 'PENDING']
    );
    if (!wr.rows[0]) throw Object.assign(new Error('Not found or already processed'), { status: 404 });

    await client.query(
      `UPDATE withdrawal_requests SET status='REJECTED', admin_note=$1, processed_at=NOW() WHERE id=$2`,
      [admin_note || 'Rejected by admin', req.params.id]
    );
    await client.query(
      `UPDATE transactions SET status='FAILED', updated_at=NOW() WHERE id=$1`,
      [wr.rows[0].transaction_id]
    );
    // Refund wallet
    await client.query(
      'UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2',
      [wr.rows[0].amount, wr.rows[0].user_id]
    );
    await cache.del(`user:balance:${wr.rows[0].user_id}`);
    logger.info(`Admin ${req.user.id} rejected withdrawal ${req.params.id} — refunded ₹${wr.rows[0].amount}`);
    res.json({ success: true, message: 'Withdrawal rejected. Amount refunded to user wallet.' });
  });
});

// GET /api/admin/questions
router.get('/questions', async (req, res) => {
  const result = await query(
    `SELECT q.*, u.name AS created_by_name FROM questions q
     LEFT JOIN users u ON q.created_by = u.id
     ORDER BY q.created_at DESC LIMIT 200`
  );
  res.json(result.rows);
});

// POST /api/admin/questions
router.post('/questions', [
  body('question_text').trim().notEmpty().isLength({ min: 10 }),
  body('option_a').trim().notEmpty(),
  body('option_b').trim().notEmpty(),
  body('option_c').trim().notEmpty(),
  body('option_d').trim().notEmpty(),
  body('correct_option').isIn(['A','B','C','D']),
  body('category').optional().trim(),
  body('difficulty').optional().isIn(['easy','medium','hard']),
  body('difficulty_weight').optional().isFloat({ min: 0.5, max: 3.0 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { question_text, option_a, option_b, option_c, option_d, correct_option, category, difficulty, difficulty_weight } = req.body;
  const result = await query(
    `INSERT INTO questions (question_text, option_a, option_b, option_c, option_d, correct_option, category, difficulty, difficulty_weight, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [question_text, option_a, option_b, option_c, option_d, correct_option, category || 'general', difficulty || 'medium', difficulty_weight || 1.0, req.user.id]
  );
  res.status(201).json(result.rows[0]);
});

// DELETE /api/admin/questions/:id
router.delete('/questions/:id', async (req, res) => {
  await query('UPDATE questions SET is_active = FALSE WHERE id = $1', [req.params.id]);
  res.json({ success: true });
});

// GET /api/admin/games
router.get('/games', async (req, res) => {
  const result = await query(`
    SELECT g.*, COUNT(gp.id)::int AS participant_count, u.name AS created_by_name
    FROM games g
    LEFT JOIN game_participants gp ON g.id = gp.game_id AND gp.payment_status = 'PAID'
    LEFT JOIN users u ON g.created_by = u.id
    GROUP BY g.id, u.name
    ORDER BY g.created_at DESC LIMIT 100
  `);
  res.json(result.rows);
});

// POST /api/admin/games
router.post('/games', [
  body('title').trim().notEmpty().isLength({ min: 5, max: 200 }),
  body('entry_fee').isFloat({ min: 10 }),
  body('max_players').isInt({ min: 2, max: 10000 }),
  body('starts_at').isISO8601(),
  body('platform_fee_percent').optional().isFloat({ min: 5, max: 30 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { title, entry_fee, max_players, starts_at, platform_fee_percent = 15 } = req.body;
  const result = await query(
    `INSERT INTO games (title, entry_fee, max_players, starts_at, platform_fee_percent, created_by, status)
     VALUES ($1,$2,$3,$4,$5,$6,'WAITING') RETURNING *`,
    [title, entry_fee, max_players, starts_at, platform_fee_percent, req.user.id]
  );
  await cache.del('games:active');
  res.status(201).json(result.rows[0]);
});

// POST /api/admin/games/:id/start
router.post('/games/:id/start', async (req, res) => {
  const { id } = req.params;
  const questionsResult = await query(
    'SELECT id FROM questions WHERE is_active = TRUE ORDER BY RANDOM() LIMIT 10'
  );
  if (questionsResult.rows.length < 10) {
    return res.status(400).json({ error: 'Need at least 10 active questions to start a game' });
  }
  const questionIds = questionsResult.rows.map(q => q.id);
  await query(
    'UPDATE games SET status = $1, question_ids = $2 WHERE id = $3',
    ['LIVE', questionIds, id]
  );
  await cache.del('games:active');
  await cache.del(`game:${id}`);

  const io = req.app.get('io');
  io?.to(`game:${id}`).emit('game_started', { gameId: id });
  io?.emit('game_status_change', { gameId: id, status: 'LIVE' });

  logger.info(`Admin ${req.user.id} started game ${id}`);
  res.json({ success: true, question_ids: questionIds });
});

// POST /api/admin/games/:id/end  — prize distribution
router.post('/games/:id/end', async (req, res) => {
  const { id: gameId } = req.params;

  await withTransaction(async (client) => {
    const gameRes = await client.query('SELECT * FROM games WHERE id = $1 FOR UPDATE', [gameId]);
    const game    = gameRes.rows[0];
    if (!game) throw Object.assign(new Error('Game not found'), { status: 404 });
    if (game.status === 'ENDED') throw Object.assign(new Error('Game already ended'), { status: 400 });

    const participants = await client.query(`
      SELECT gp.user_id, gp.score, gp.time_taken
      FROM game_participants gp
      WHERE gp.game_id = $1 AND gp.payment_status = 'PAID'
      ORDER BY gp.score DESC, gp.time_taken ASC
    `, [gameId]);

    const prizePool = parseFloat(game.prize_pool);
    const prizes    = calculatePrizes(participants.rows.length, prizePool);

    for (let i = 0; i < participants.rows.length; i++) {
      const p        = participants.rows[i];
      const rank     = i + 1;
      const winnings = prizes[i] || 0;

      await client.query(
        'UPDATE game_participants SET rank=$1, winnings=$2 WHERE game_id=$3 AND user_id=$4',
        [rank, winnings, gameId, p.user_id]
      );

      if (winnings > 0) {
        await client.query(
          'UPDATE users SET wallet_balance=wallet_balance+$1, total_wins=total_wins+1, total_winnings=total_winnings+$1 WHERE id=$2',
          [winnings, p.user_id]
        );
        await client.query(
          `INSERT INTO transactions (user_id, type, amount, status, reference_id, note)
           VALUES ($1,'GAME_WIN',$2,'SUCCESS',$3,$4)`,
          [p.user_id, winnings, gameId, `Prize rank #${rank}`]
        );
        // Update Redis leaderboard
        await cache.setLeaderboardScore(gameId, p.user_id, p.score, p.time_taken);
        await cache.del(`user:balance:${p.user_id}`);
      }
    }

    const winnerId = participants.rows[0]?.user_id || null;
    await client.query(
      'UPDATE games SET status=$1, ended_at=NOW(), winner_id=$2 WHERE id=$3',
      ['ENDED', winnerId, gameId]
    );

    await cache.del('games:active');
    await cache.del(`game:${gameId}`);

    const io = req.app.get('io');
    io?.to(`game:${gameId}`).emit('game_ended', { gameId, winnerId });
    io?.emit('game_status_change', { gameId, status: 'ENDED' });

    logger.info(`Game ${gameId} ended. ${participants.rows.length} players. Pool: ₹${prizePool}`);
    res.json({ success: true, players: participants.rows.length, prize_pool: prizePool });
  });
});

// FIX 6: Prize distribution with 15% platform fee already removed at entry
function calculatePrizes(count, pool) {
  if (count === 0) return [];
  if (count === 1) return [pool];
  if (count <= 5)  return [pool * 0.70, pool * 0.30];
  if (count <= 20) return [pool * 0.50, pool * 0.30, pool * 0.20];
  // Top 20% share equally for large games
  const topN = Math.max(1, Math.floor(count * 0.20));
  const each = parseFloat((pool / topN).toFixed(2));
  return Array(topN).fill(each);
}

module.exports = router;
