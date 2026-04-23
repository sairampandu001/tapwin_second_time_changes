const jwt = require('jsonwebtoken');
const { query } = require('../config/db');
const { cache } = require('../config/redis');
const logger = require('../config/logger');

const ACCESS_TTL  = '7d';
const REFRESH_TTL = 7 * 24 * 60 * 60;

const generateAccessToken = (userId) => {
  return jwt.sign(
    { userId, iat: Math.floor(Date.now() / 1000) },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TTL, issuer: 'tapwin', audience: 'tapwin-app' }
  );
};

const generateRefreshToken = () => {
  const { randomBytes } = require('crypto');
  return randomBytes(64).toString('hex');
};

const issueTokenPair = async (userId) => {
  const accessToken  = generateAccessToken(userId);
  const refreshToken = generateRefreshToken();
  await cache.storeRefreshToken(userId, refreshToken, REFRESH_TTL);
  return { accessToken, refreshToken, expiresIn: ACCESS_TTL };
};

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }
    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, {
        issuer: 'tapwin', audience: 'tapwin-app',
      });
    } catch (jwtErr) {
      if (jwtErr.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Token expired', code: 'TOKEN_EXPIRED' });
      }
      return res.status(401).json({ error: 'Invalid token' });
    }

    const revoked = await cache.isTokenRevoked(decoded.userId, decoded.iat);
    if (revoked) {
      return res.status(401).json({ error: 'Token revoked, please log in again' });
    }

    const result = await query(
      'SELECT id, phone, name, email, wallet_balance, is_blocked, is_admin, kyc_verified FROM users WHERE id = $1',
      [decoded.userId]
    );
    if (!result.rows[0]) return res.status(401).json({ error: 'User not found' });
    if (result.rows[0].is_blocked) return res.status(403).json({ error: 'Account suspended. Contact support@tapwin.in' });

    req.user = result.rows[0];
    next();
  } catch (err) {
    logger.error('Auth middleware error:', err.message);
    return res.status(500).json({ error: 'Authentication error' });
  }
};

const requireAdmin = (req, res, next) => {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'Admin access required' });
  next();
};

const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'tapwin', audience: 'tapwin-app' });
      const revoked = await cache.isTokenRevoked(decoded.userId, decoded.iat);
      if (!revoked) {
        const result = await query('SELECT id, phone, name, is_admin FROM users WHERE id = $1', [decoded.userId]);
        if (result.rows[0]) req.user = result.rows[0];
      }
    }
  } catch { /* ignore */ }
  next();
};

module.exports = { authenticate, requireAdmin, optionalAuth, issueTokenPair, generateAccessToken };
