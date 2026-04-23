const express = require('express');
const router = express.Router();
const { query } = require('../config/db');
const { authenticate } = require('../middleware/auth');

// GET /api/users/leaderboard - Global leaderboard
router.get('/leaderboard', async (req, res) => {
  const result = await query(`
    SELECT id, name, total_wins, total_games, total_winnings,
           ROUND(CASE WHEN total_games > 0 THEN (total_wins::float / total_games) * 100 ELSE 0 END, 1) as win_rate
    FROM users
    WHERE is_blocked = FALSE
    ORDER BY total_winnings DESC, total_wins DESC
    LIMIT 50
  `);
  res.json(result.rows);
});

// GET /api/users/:id/profile - Public profile
router.get('/:id/profile', async (req, res) => {
  const result = await query(`
    SELECT id, name, total_wins, total_games, total_winnings, created_at
    FROM users WHERE id = $1 AND is_blocked = FALSE
  `, [req.params.id]);

  if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
  res.json(result.rows[0]);
});

module.exports = router;
