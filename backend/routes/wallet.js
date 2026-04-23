const express = require('express');
const router  = express.Router();
const { body, validationResult } = require('express-validator');
const { query, withTransaction } = require('../config/db');
const { cache }   = require('../config/redis');
const { authenticate } = require('../middleware/auth');
const logger = require('../config/logger');

const MIN_WITHDRAWAL      = 100;
const MAX_WITHDRAWAL_DAY  = 10000;  // ₹10,000 per day before KYC
const MAX_WITHDRAWAL_KYC  = 100000; // ₹1,00,000 per day after KYC
const KYC_REQUIRED_ABOVE  = 10000;  // PAN/KYC required above ₹10k total withdrawals

// GET /api/wallet/balance
router.get('/balance', authenticate, async (req, res) => {
  // Try cache first
  const cached = await cache.get(`user:balance:${req.user.id}`);
  if (cached !== null) return res.json({ balance: cached });

  const result = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user.id]);
  await cache.set(`user:balance:${req.user.id}`, result.rows[0].wallet_balance, 5);
  res.json({ balance: result.rows[0].wallet_balance });
});

// GET /api/wallet/transactions
router.get('/transactions', authenticate, async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const offset = (parseInt(page) - 1) * parseInt(limit);

  const [rows, count] = await Promise.all([
    query(
      'SELECT id, type, amount, status, note, created_at FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',
      [req.user.id, limit, offset]
    ),
    query('SELECT COUNT(*)::int AS total FROM transactions WHERE user_id = $1', [req.user.id]),
  ]);

  res.json({
    transactions: rows.rows,
    total:        count.rows[0].total,
    page:         parseInt(page),
    pages:        Math.ceil(count.rows[0].total / parseInt(limit)),
  });
});

// POST /api/wallet/withdraw  — FIX 4: KYC guard + daily limit + approval queue
router.post('/withdraw', authenticate, [
  body('amount').isFloat({ min: MIN_WITHDRAWAL }).withMessage(`Minimum withdrawal is ₹${MIN_WITHDRAWAL}`),
  body('upi_id').matches(/^[\w.\-_]{2,256}@[a-zA-Z]{2,64}$/).withMessage('Invalid UPI ID'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { amount, upi_id } = req.body;
  const userId = req.user.id;
  const amountNum = parseFloat(amount);

  // Rate limit: 3 withdrawal requests per day per user
  const rl = await cache.checkRateLimit(`withdraw_req:${userId}`, 3, 86400);
  if (!rl.allowed) return res.status(429).json({ error: 'Max 3 withdrawal requests per day.' });

  await withTransaction(async (client) => {
    // Lock user row
    const userResult = await client.query(
      'SELECT wallet_balance, kyc_verified, total_winnings FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    const user    = userResult.rows[0];
    const balance = parseFloat(user.wallet_balance);

    if (balance < amountNum) {
      throw Object.assign(new Error('Insufficient balance'), { status: 400 });
    }

    // FIX 4: KYC check — required if total winnings ever crossed ₹10k
    if (!user.kyc_verified && parseFloat(user.total_winnings) >= KYC_REQUIRED_ABOVE) {
      throw Object.assign(new Error('KYC verification required for withdrawals above ₹10,000 in total winnings. Contact support@tapwin.in'), { status: 403 });
    }

    // Daily withdrawal limit
    const dailyLimit = user.kyc_verified ? MAX_WITHDRAWAL_KYC : MAX_WITHDRAWAL_DAY;
    const todayTotal = await client.query(
      `SELECT COALESCE(SUM(amount), 0)::float AS total
       FROM transactions
       WHERE user_id = $1 AND type = 'WITHDRAWAL' AND status != 'FAILED'
         AND created_at > NOW() - INTERVAL '24 hours'`,
      [userId]
    );
    const todayWithdrawn = todayTotal.rows[0].total;
    if (todayWithdrawn + amountNum > dailyLimit) {
      throw Object.assign(new Error(
        `Daily withdrawal limit is ₹${dailyLimit.toLocaleString('en-IN')}. You have withdrawn ₹${todayWithdrawn.toLocaleString('en-IN')} today.`
      ), { status: 400 });
    }

    // Deduct balance immediately (hold state)
    await client.query(
      'UPDATE users SET wallet_balance = wallet_balance - $1 WHERE id = $2',
      [amountNum, userId]
    );

    // FIX 4: PENDING status — manual approval queue; not instant
    // (In production, cron job or admin approves and triggers actual UPI transfer via Razorpay Payout API)
    const txResult = await client.query(
      `INSERT INTO transactions (user_id, type, amount, status, note)
       VALUES ($1, 'WITHDRAWAL', $2, 'PENDING', $3) RETURNING id`,
      [userId, amountNum, `Withdrawal to UPI: ${upi_id} — Pending approval`]
    );

    // Store UPI ID and tx ID for admin to process
    await client.query(
      `INSERT INTO withdrawal_requests (transaction_id, user_id, upi_id, amount, status)
       VALUES ($1, $2, $3, $4, 'PENDING')
       ON CONFLICT DO NOTHING`,
      [txResult.rows[0].id, userId, upi_id, amountNum]
    );

    await cache.del(`user:balance:${userId}`);
    logger.info(`Withdrawal request: ₹${amountNum} from user ${userId} to UPI ${upi_id}`);

    res.json({
      success: true,
      message: `₹${amountNum} withdrawal submitted. Will be credited to ${upi_id} within 24 hours after verification.`,
      request_id: txResult.rows[0].id,
    });
  });
});

module.exports = router;
