const express = require('express');
const router  = express.Router();
const { query } = require('../config/db');
const { cache } = require('../config/redis');
const { authenticate } = require('../middleware/auth');
const logger = require('../config/logger');

/* GET /api/quiz/:gameId/questions ── shuffled, no correct answers */
router.get('/:gameId/questions', authenticate, async (req, res) => {
  const { gameId } = req.params;
  const userId     = req.user.id;

  /* must be a paid participant */
  const partCheck = await query(
    "SELECT id FROM game_participants WHERE game_id=$1 AND user_id=$2 AND payment_status='PAID'",
    [gameId, userId]
  );
  if (!partCheck.rows[0]) return res.status(403).json({ error: 'Not a paid participant of this game' });

  /* game must be LIVE */
  const gameCheck = await query('SELECT status, question_ids FROM games WHERE id=$1', [gameId]);
  if (!gameCheck.rows[0])             return res.status(404).json({ error: 'Game not found' });
  if (gameCheck.rows[0].status !== 'LIVE') return res.status(400).json({ error: 'Game is not live' });

  /* already submitted? */
  const submitted = await query(
    'SELECT COUNT(*)::int AS n FROM submissions WHERE game_id=$1 AND user_id=$2',
    [gameId, userId]
  );
  if (submitted.rows[0].n > 0) return res.status(400).json({ error: 'You have already submitted answers for this game' });

  /* fetch questions — hide correct_option */
  const qIds = gameCheck.rows[0].question_ids;
  let qResult;
  if (qIds?.length > 0) {
    qResult = await query(
      'SELECT id, question_text, option_a, option_b, option_c, option_d, category, difficulty, difficulty_weight FROM questions WHERE id=ANY($1) AND is_active=TRUE',
      [qIds]
    );
  } else {
    qResult = await query(
      'SELECT id, question_text, option_a, option_b, option_c, option_d, category, difficulty, difficulty_weight FROM questions WHERE is_active=TRUE ORDER BY RANDOM() LIMIT 10'
    );
  }

  /* deterministic per-user shuffle (anti-answer-sharing) */
  const seed    = userId.replace(/-/g, '');
  const seedNum = parseInt(seed.slice(0, 8), 16);
  const shuffled = [...qResult.rows].sort((a, b) => {
    const ha = parseInt(a.id.replace(/-/g, '').slice(0, 8), 16) ^ seedNum;
    const hb = parseInt(b.id.replace(/-/g, '').slice(0, 8), 16) ^ seedNum;
    return ha - hb;
  });

  res.json(shuffled);
});

/* POST /api/quiz/:gameId/submit ── single attempt enforced */
router.post('/:gameId/submit', authenticate, async (req, res) => {
  const { gameId } = req.params;
  const userId     = req.user.id;
  const { answers, totalTimeTaken, tabWarnings = 0, suspiciousClicks = 0 } = req.body;

  if (!Array.isArray(answers) || answers.length === 0) {
    return res.status(400).json({ error: 'Invalid answers payload' });
  }

  /* paid participant check */
  const partCheck = await query(
    "SELECT id FROM game_participants WHERE game_id=$1 AND user_id=$2 AND payment_status='PAID'",
    [gameId, userId]
  );
  if (!partCheck.rows[0]) return res.status(403).json({ error: 'Not a paid participant' });

  /* duplicate-submission guard */
  const dup = await query(
    'SELECT COUNT(*)::int AS n FROM submissions WHERE game_id=$1 AND user_id=$2',
    [gameId, userId]
  );
  if (dup.rows[0].n > 0) return res.status(400).json({ error: 'Already submitted for this game' });

  /* game must still be LIVE */
  const game = await query('SELECT status FROM games WHERE id=$1', [gameId]);
  if (!game.rows[0] || game.rows[0].status !== 'LIVE') {
    return res.status(400).json({ error: 'Game is not currently active' });
  }

  /* fetch correct answers */
  const qIds    = answers.map(a => a.questionId);
  const qResult = await query('SELECT id, correct_option, difficulty_weight FROM questions WHERE id=ANY($1)', [qIds]);
  const qMap: Record<string, { correct_option: string; difficulty_weight: number }> = {};
  qResult.rows.forEach(q => { qMap[q.id] = q; });

  /* score + insert submissions */
  let rawScore    = 0;
  let weightedScore = 0;
  const insertRows: string[] = [];
  const insertParams: any[]  = [];
  let pi = 1;

  for (const a of answers) {
    const q          = qMap[a.questionId];
    const isCorrect  = q && a.selectedOption?.toUpperCase() === q.correct_option;
    if (isCorrect) {
      rawScore++;
      weightedScore += (q.difficulty_weight ?? 1.0);
    }
    insertRows.push(`($${pi},$${pi+1},$${pi+2},$${pi+3},$${pi+4},$${pi+5})`);
    insertParams.push(gameId, userId, a.questionId, a.selectedOption?.toUpperCase() || null, isCorrect, a.timeTakenMs || 0);
    pi += 6;
  }

  if (insertRows.length > 0) {
    await query(
      `INSERT INTO submissions (game_id, user_id, question_id, selected_option, is_correct, time_taken_ms)
       VALUES ${insertRows.join(',')}`,
      insertParams
    );
  }

  /* update participant record */
  const timeTakenMs = Math.round(totalTimeTaken || 60000);
  await query(
    `UPDATE game_participants SET score=$1, time_taken=$2 WHERE game_id=$3 AND user_id=$4`,
    [rawScore, timeTakenMs, gameId, userId]
  );

  /* log anti-cheat flags */
  if (tabWarnings > 2 || suspiciousClicks > 5) {
    logger.warn(`[anti-cheat] game=${gameId} user=${userId} tabs=${tabWarnings} fast_clicks=${suspiciousClicks}`);
  }

  /* increment total_games */
  await query('UPDATE users SET total_games = total_games + 1 WHERE id=$1', [userId]);

  /* update Redis live leaderboard */
  await cache.setLeaderboardScore(gameId, userId, rawScore, timeTakenMs);

  /* broadcast score update via Socket.io */
  const io = req.app.get('io');
  io?.to(`game:${gameId}`).emit('score_update', {
    userId,
    score:    rawScore,
    timeTaken: timeTakenMs,
  });

  logger.info(`Submission: game=${gameId} user=${userId} score=${rawScore}/10 time=${timeTakenMs}ms`);

  res.json({
    success:       true,
    score:         rawScore,
    weightedScore: parseFloat(weightedScore.toFixed(2)),
    maxScore:      answers.length,
    timeTakenMs,
  });
});

module.exports = router;
