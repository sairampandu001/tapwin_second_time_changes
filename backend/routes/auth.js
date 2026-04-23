const express = require('express');
const router  = express.Router();
const { body, validationResult } = require('express-validator');
const { query }   = require('../config/db');
const { cache }   = require('../config/redis');
const { authenticate, issueTokenPair } = require('../middleware/auth');
const logger = require('../config/logger');

const generateOTP = () => Math.floor(100000 + Math.random() * 900000).toString();

const sendOTP = async (phone, otp) => {
  logger.info(`[OTP] +91${phone} → ${otp}`);
  // PRODUCTION: swap with MSG91 / Twilio / TextLocal
  return true;
};

// POST /api/auth/send-otp
router.post('/send-otp', [
  body('phone').matches(/^[6-9]\d{9}$/).withMessage('Invalid Indian mobile number'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { phone } = req.body;

  // Redis rate-limit: 5 OTPs per phone per hour
  const rl = await cache.checkRateLimit(`otp_limit:${phone}`, 5, 3600);
  if (!rl.allowed) return res.status(429).json({ error: 'Too many OTP requests. Try again in 1 hour.' });

  const otp       = generateOTP();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await query('DELETE FROM otps WHERE phone = $1', [phone]);
  await query('INSERT INTO otps (phone, otp, expires_at) VALUES ($1, $2, $3)', [phone, otp, expiresAt]);
  await sendOTP(phone, otp);

  res.json({
    message: 'OTP sent successfully',
    debug_otp: process.env.NODE_ENV !== 'production' ? otp : undefined,
  });
});

// POST /api/auth/verify-otp
router.post('/verify-otp', [
  body('phone').matches(/^[6-9]\d{9}$/).withMessage('Invalid phone number'),
  body('otp').isLength({ min: 6, max: 6 }).isNumeric(),
  body('name').optional().trim().isLength({ min: 2, max: 100 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { phone, otp, name } = req.body;

  // Brute-force guard: 5 attempts per 15 min
  const bf = await cache.checkRateLimit(`otp_verify:${phone}`, 5, 900);
  if (!bf.allowed) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });

  const otpResult = await query(
    'SELECT * FROM otps WHERE phone = $1 AND otp = $2 AND verified = FALSE AND expires_at > NOW()',
    [phone, otp]
  );
  if (!otpResult.rows[0]) return res.status(400).json({ error: 'Invalid or expired OTP' });

  await cache.del(`otp_verify:${phone}`);
  await query('UPDATE otps SET verified = TRUE WHERE id = $1', [otpResult.rows[0].id]);

  let userResult = await query('SELECT * FROM users WHERE phone = $1', [phone]);
  let user = userResult.rows[0];
  let isNewUser = false;

  if (!user) {
    const ins = await query(
      'INSERT INTO users (phone, name) VALUES ($1, $2) RETURNING *',
      [phone, name || `Player${phone.slice(-4)}`]
    );
    user = ins.rows[0];
    isNewUser = true;
  } else if (name && !user.name) {
    await query('UPDATE users SET name = $1 WHERE id = $2', [name, user.id]);
    user.name = name;
  }

  const { accessToken, refreshToken } = await issueTokenPair(user.id);

  res.json({
    accessToken,
    refreshToken,
    user: {
      id: user.id, phone: user.phone, name: user.name,
      wallet_balance: user.wallet_balance, is_admin: user.is_admin,
      total_games: user.total_games, total_wins: user.total_wins,
    },
    isNewUser,
  });
});

// POST /api/auth/refresh  — rotate refresh token
router.post('/refresh', [
  body('refreshToken').notEmpty(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { refreshToken } = req.body;
  const userId = await cache.verifyRefreshToken(refreshToken);
  if (!userId) return res.status(401).json({ error: 'Invalid or expired refresh token' });

  await cache.revokeRefreshToken(refreshToken); // rotation
  const tokens = await issueTokenPair(userId);
  const u = await query('SELECT id, phone, name, wallet_balance, is_admin FROM users WHERE id = $1', [userId]);

  res.json({ ...tokens, user: u.rows[0] });
});

// POST /api/auth/logout
router.post('/logout', authenticate, async (req, res) => {
  const { refreshToken } = req.body;
  if (refreshToken) await cache.revokeRefreshToken(refreshToken);
  await cache.revokeAllUserTokens(req.user.id);
  res.json({ message: 'Logged out' });
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  const result = await query(
    'SELECT id, phone, name, email, wallet_balance, total_games, total_wins, total_winnings, is_admin, kyc_verified, created_at FROM users WHERE id = $1',
    [req.user.id]
  );
  res.json(result.rows[0]);
});

// PUT /api/auth/profile
router.put('/profile', authenticate, [
  body('name').optional().trim().isLength({ min: 2, max: 100 }),
  body('email').optional().isEmail().normalizeEmail(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { name, email } = req.body;
  const updates = []; const values = []; let p = 1;
  if (name)  { updates.push(`name = $${p++}`);  values.push(name); }
  if (email) { updates.push(`email = $${p++}`); values.push(email); }
  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });

  values.push(req.user.id);
  const result = await query(
    `UPDATE users SET ${updates.join(', ')} WHERE id = $${p} RETURNING id, phone, name, email, wallet_balance`,
    values
  );
  res.json(result.rows[0]);
});

module.exports = router;
