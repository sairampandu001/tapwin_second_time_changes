const express  = require('express');
const router   = express.Router();
const Razorpay = require('razorpay');
const crypto   = require('crypto');
const { body, validationResult } = require('express-validator');
const { query }   = require('../config/db');
const { cache }   = require('../config/redis');
const { authenticate } = require('../middleware/auth');
const logger = require('../config/logger');

const razorpay = new Razorpay({
  key_id:     process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// POST /api/payment/create-order
// FIX 6: stricter rate limit handled at Nginx (limit_req zone=payment burst=5)
router.post('/create-order', authenticate, [
  body('amount').isInt({ min: 50, max: 50000 }).withMessage('Amount must be ₹50–₹50,000'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { amount } = req.body;

  // Redis: max 10 deposit attempts per user per hour
  const rl = await cache.checkRateLimit(`deposit:${req.user.id}`, 10, 3600);
  if (!rl.allowed) return res.status(429).json({ error: 'Too many deposit attempts. Try again later.' });

  const amountInPaise = amount * 100;
  const receipt = `dep_${req.user.id.slice(0, 8)}_${Date.now()}`;

  const order = await razorpay.orders.create({
    amount:   amountInPaise,
    currency: 'INR',
    receipt,
    notes:    { userId: req.user.id, purpose: 'wallet_deposit' },
  });

  // Record pending transaction
  await query(
    'INSERT INTO transactions (user_id, type, amount, status, razorpay_order_id, note) VALUES ($1,$2,$3,$4,$5,$6)',
    [req.user.id, 'DEPOSIT', amount, 'PENDING', order.id, 'Wallet deposit via Razorpay']
  );

  logger.info(`Payment order created: ${order.id} for user ${req.user.id} amount ₹${amount}`);

  res.json({
    orderId:  order.id,
    amount:   amountInPaise,
    currency: 'INR',
    key:      process.env.RAZORPAY_KEY_ID,
  });
});

// POST /api/payment/verify
router.post('/verify', authenticate, [
  body('razorpay_order_id').notEmpty(),
  body('razorpay_payment_id').notEmpty(),
  body('razorpay_signature').notEmpty(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  // Idempotency: if this payment was already verified, return cached result
  const idempotencyKey = `payment_verify:${razorpay_payment_id}`;
  const { exists, value: cached } = await cache.setIdempotencyKey(idempotencyKey, { pending: true }, 86400);
  if (exists && cached?.success) {
    return res.json({ ...cached, idempotent: true });
  }

  // Signature verification — MUST do this first
  const expectedSig = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (expectedSig !== razorpay_signature) {
    logger.warn(`Invalid payment signature for order ${razorpay_order_id} user ${req.user.id}`);
    await cache.del(`idempotent:${idempotencyKey}`);
    return res.status(400).json({ error: 'Invalid payment signature' });
  }

  // Fetch & update transaction atomically
  const transResult = await query(
    'SELECT * FROM transactions WHERE razorpay_order_id = $1 AND user_id = $2 AND status = $3 FOR UPDATE',
    [razorpay_order_id, req.user.id, 'PENDING']
  );

  if (!transResult.rows[0]) {
    // Already processed — idempotent success
    const userResult = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user.id]);
    return res.json({ success: true, message: 'Already processed', new_balance: userResult.rows[0].wallet_balance });
  }

  const transaction = transResult.rows[0];

  await query(
    'UPDATE transactions SET status=$1, razorpay_payment_id=$2, razorpay_signature=$3, updated_at=NOW() WHERE id=$4',
    ['SUCCESS', razorpay_payment_id, razorpay_signature, transaction.id]
  );

  await query('UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2', [transaction.amount, req.user.id]);

  // Invalidate cached balance
  await cache.del(`user:balance:${req.user.id}`);

  const userResult = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user.id]);
  const newBalance = userResult.rows[0].wallet_balance;

  logger.info(`Payment verified: ${razorpay_payment_id} +₹${transaction.amount} for user ${req.user.id}`);

  const response = { success: true, message: `₹${transaction.amount} added to wallet`, new_balance: newBalance };
  await cache.setIdempotencyKey(idempotencyKey, response, 86400);

  res.json(response);
});

module.exports = router;
