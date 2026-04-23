'use client';

import { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { useGameAudio } from '@/hooks/useGameAudio';
import { fireWinConfetti, fireSmallConfetti } from '@/lib/confetti';
import { getSocket } from '@/lib/socket';

interface Leader {
  rank: number;
  score: number;
  time_taken: number;
  winnings: number;
  name: string;
  phone?: string;
  userId?: string;
}

interface MyResult {
  participant: {
    rank: number;
    score: number;
    time_taken: number;
    winnings: number;
    total_players: number;
    title: string;
    prize_pool: number;
    entry_fee: number;
  };
  submissions: {
    id: string;
    question_text: string;
    selected_option: string;
    correct_option: string;
    is_correct: boolean;
    time_taken_ms: number;
  }[];
}

const RANK_EMOJI = (r: number) =>
  r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : `#${r}`;

const RANK_COLOR = (r: number) =>
  r === 1 ? 'text-neon-gold' :
  r === 2 ? 'text-gray-300'  :
  r === 3 ? 'text-yellow-600' : 'text-gray-500';

/* Animated number counter */
function CountUp({ target, prefix = '', suffix = '', duration = 1200 }: {
  target: number; prefix?: string; suffix?: string; duration?: number;
}) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const tick = () => {
      const elapsed = Date.now() - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [target, duration]);
  return <>{prefix}{display.toLocaleString('en-IN')}{suffix}</>;
}

export default function ResultsPage() {
  const { id: gameId } = useParams() as { id: string };
  const { user, accessToken, refreshUser } = useAuthStore();
  const router = useRouter();
  const { play } = useGameAudio();

  const [myResult, setMyResult]       = useState<MyResult | null>(null);
  const [leaderboard, setLeaderboard] = useState<Leader[]>([]);
  const [loading, setLoading]         = useState(true);
  const [tab, setTab]                 = useState<'mine' | 'board'>('mine');
  const [liveUpdates, setLiveUpdates] = useState<Leader[]>([]);
  const celebratedRef                 = useRef(false);

  /* load results */
  useEffect(() => {
    const load = async () => {
      try {
        const [myRes, lbRes] = await Promise.allSettled([
          api.get(`/games/${gameId}/my-result`),
          api.get(`/games/${gameId}/leaderboard`),
        ]);

        if (myRes.status === 'fulfilled') {
          const data = myRes.value.data as MyResult;
          setMyResult(data);

          if (!celebratedRef.current && data.participant.rank) {
            celebratedRef.current = true;
            if (data.participant.rank === 1) {
              play('win');
              setTimeout(fireWinConfetti, 300);
            } else if (data.participant.rank <= 3) {
              play('correct');
              setTimeout(fireSmallConfetti, 300);
            }
          }
        }

        if (lbRes.status === 'fulfilled') {
          setLeaderboard(lbRes.value.data);
        }
      } finally {
        setLoading(false);
        refreshUser();
      }
    };

    load();
    // re-poll once after 6 s in case game just ended
    const retryId = setTimeout(load, 6000);

    /* real-time score_update socket */
    if (accessToken) {
      const socket = getSocket(accessToken);
      socket.on('score_update', (data: { userId: string; score: number }) => {
        setLiveUpdates(prev => {
          const existing = prev.findIndex(e => e.userId === data.userId);
          if (existing >= 0) {
            const next = [...prev];
            next[existing] = { ...next[existing], score: data.score };
            return next;
          }
          return prev;
        });
      });
      return () => {
        clearTimeout(retryId);
        socket.off('score_update');
      };
    }
    return () => clearTimeout(retryId);
  }, [gameId, accessToken]);

  const p = myResult?.participant;

  /* ── Loading ──────────────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="min-h-screen bg-dark-900 flex flex-col items-center justify-center gap-6">
        <motion.div
          className="text-7xl"
          animate={{ rotate: [0, 12, -12, 0] }}
          transition={{ repeat: Infinity, duration: 1.2 }}
        >🏆</motion.div>
        <p className="font-display text-xl text-neon-cyan animate-pulse tracking-widest">
          TALLYING RESULTS…
        </p>
      </div>
    );
  }

  const board = liveUpdates.length > 0 ? liveUpdates : leaderboard;

  return (
    <div className="min-h-screen bg-dark-900 bg-grid pb-24">

      {/* Header */}
      <div className="glass safe-top sticky top-0 z-40">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center">
          <Link href="/lobby" className="text-neon-cyan hover:opacity-70 transition-opacity mr-3 text-lg">←</Link>
          <h1 className="font-display text-xl font-bold text-white flex-1">BATTLE RESULTS</h1>
          {p?.winnings > 0 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.5, type: 'spring', stiffness: 300 }}
              className="text-neon-gold font-display font-bold text-sm px-3 py-1 rounded-xl border border-neon-gold/30 bg-neon-gold/5"
            >
              +₹{Number(p.winnings).toFixed(0)} 🏆
            </motion.span>
          )}
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-5">

        {/* My rank card */}
        {p && (
          <motion.div
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
            className="glass rounded-3xl p-6 mb-5 text-center relative overflow-hidden"
          >
            {/* Rank glow bg */}
            {p.rank <= 3 && (
              <div
                className="absolute inset-0 opacity-[0.07]"
                style={{
                  background: p.rank === 1
                    ? 'radial-gradient(ellipse at center, #FFD700, transparent 70%)'
                    : p.rank === 2
                    ? 'radial-gradient(ellipse at center, #C0C0C0, transparent 70%)'
                    : 'radial-gradient(ellipse at center, #CD7F32, transparent 70%)',
                }}
              />
            )}

            {/* Rank badge */}
            <motion.div
              initial={{ scale: 0, rotate: -20 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 0.2, type: 'spring', stiffness: 260 }}
              className="text-7xl mb-2"
            >
              {p.rank ? RANK_EMOJI(p.rank) : '⏳'}
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
            >
              {p.rank ? (
                <>
                  <p className={`font-display text-5xl font-bold ${RANK_COLOR(p.rank)}`}>
                    RANK #{p.rank}
                  </p>
                  <p className="text-gray-500 text-sm font-mono mt-1 mb-4">
                    out of {p.total_players} players
                  </p>
                </>
              ) : (
                <p className="text-gray-400 text-xl mb-4">Results processing…</p>
              )}
            </motion.div>

            {/* Score / time / winnings row */}
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                { label: 'CORRECT', value: p.score, color: 'text-neon-cyan',   suffix: '/10' },
                { label: 'TIME',    value: Math.round((p.time_taken || 0) / 1000), color: 'text-neon-purple', suffix: 's' },
                { label: 'WON',     value: 0,      color: p.winnings > 0 ? 'text-neon-gold' : 'text-gray-600', prefix: '₹', rawStr: p.winnings > 0 ? Number(p.winnings).toFixed(0) : '—' },
              ].map((s, i) => (
                <motion.div
                  key={s.label}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.4 + i * 0.08 }}
                  className="glass rounded-2xl p-3"
                >
                  <p className={`font-display font-bold text-2xl ${s.color}`}>
                    {s.rawStr ?? <CountUp target={s.value} prefix={s.prefix} suffix={s.suffix} />}
                  </p>
                  <p className="text-gray-600 text-[10px] font-mono uppercase mt-0.5">{s.label}</p>
                </motion.div>
              ))}
            </div>

            {/* Winnings banner */}
            <AnimatePresence>
              {p.winnings > 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7 }}
                  className="px-4 py-3 bg-neon-gold/8 border border-neon-gold/30 rounded-2xl"
                >
                  <p className="text-neon-gold font-display font-bold text-base">
                    🎉 ₹{Number(p.winnings).toFixed(2)} credited to your wallet!
                  </p>
                </motion.div>
              ) : p.rank ? (
                <div className="px-4 py-3 bg-dark-700 rounded-2xl">
                  <p className="text-gray-500 text-sm">Better luck next time! Keep practicing 💪</p>
                </div>
              ) : null}
            </AnimatePresence>
          </motion.div>
        )}

        {/* Tab switcher */}
        <div className="flex glass rounded-2xl p-1 mb-4 gap-1">
          {(['mine', 'board'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 py-2.5 rounded-xl font-display font-bold text-sm uppercase transition-all duration-200
                ${tab === t ? 'bg-neon-cyan text-dark-900' : 'text-gray-500 hover:text-white'}`}
            >
              {t === 'mine' ? '📊 My Answers' : `🏆 Top ${Math.min(board.length, 100)}`}
            </button>
          ))}
        </div>

        {/* ── My answers tab ──────────────────────────────────────── */}
        <AnimatePresence mode="wait">
          {tab === 'mine' && (
            <motion.div
              key="mine"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-2.5"
            >
              {(myResult?.submissions ?? []).length === 0 ? (
                <div className="text-center py-12 text-gray-600">
                  <p className="text-4xl mb-3">📭</p>
                  <p>No submissions recorded yet.</p>
                </div>
              ) : (
                myResult?.submissions.map((s, i) => (
                  <motion.div
                    key={s.id}
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className={`glass rounded-xl p-4 border ${
                      s.is_correct ? 'border-neon-green/30' : 'border-neon-pink/30'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-xl shrink-0 mt-0.5">{s.is_correct ? '✅' : '❌'}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm leading-snug mb-2">{s.question_text}</p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono">
                          <span className={s.is_correct ? 'text-neon-green' : 'text-neon-pink'}>
                            Your: {s.selected_option || 'Skipped'}
                          </span>
                          {!s.is_correct && s.correct_option && (
                            <span className="text-neon-green">Correct: {s.correct_option}</span>
                          )}
                          <span className="text-gray-600">
                            {s.time_taken_ms ? `${(s.time_taken_ms / 1000).toFixed(1)}s` : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </motion.div>
          )}

          {/* ── Leaderboard tab ──────────────────────────────────── */}
          {tab === 'board' && (
            <motion.div
              key="board"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-2"
            >
              {board.length === 0 ? (
                <div className="text-center py-12 text-gray-600">
                  <p className="text-4xl mb-3">⏳</p>
                  <p>Leaderboard updating…</p>
                </div>
              ) : (
                board.map((entry, i) => {
                  const isMe = entry.phone === user?.phone || entry.userId === user?.id;
                  return (
                    <motion.div
                      key={i}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.035 }}
                      className={`glass rounded-2xl p-3.5 flex items-center gap-3.5 transition-all ${
                        isMe ? 'border border-neon-cyan/40 bg-neon-cyan/3' : ''
                      }`}
                    >
                      {/* Rank */}
                      <span className={`font-display text-xl font-bold w-9 text-center shrink-0 ${RANK_COLOR(entry.rank)}`}>
                        {RANK_EMOJI(entry.rank)}
                      </span>

                      {/* Name + stats */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white text-sm truncate">{entry.name}</span>
                          {isMe && (
                            <span className="shrink-0 text-[10px] text-neon-cyan font-mono bg-neon-cyan/10 border border-neon-cyan/30 px-1.5 py-0.5 rounded">
                              YOU
                            </span>
                          )}
                        </div>
                        <p className="text-gray-600 text-xs font-mono">
                          {entry.score}/10 correct · {((entry.time_taken || 0) / 1000).toFixed(1)}s
                        </p>
                      </div>

                      {/* Winnings */}
                      {entry.winnings > 0 && (
                        <span className="font-display font-bold text-neon-gold text-sm shrink-0">
                          ₹{Number(entry.winnings).toFixed(0)}
                        </span>
                      )}
                    </motion.div>
                  );
                })
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Action buttons */}
        <div className="flex gap-3 mt-8">
          <Link href="/lobby"
            className="flex-1 btn-neon py-4 border border-neon-cyan/30 text-neon-cyan font-display font-bold text-lg rounded-2xl text-center hover:bg-neon-cyan/8 transition-all"
          >
            ← LOBBY
          </Link>
          <Link href="/wallet"
            className="flex-1 btn-neon py-4 bg-neon-gold text-dark-900 font-display font-bold text-lg rounded-2xl text-center hover:scale-[1.02] transition-all"
          >
            💰 WALLET
          </Link>
        </div>

        {/* Play again CTA */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.2 }}
          className="mt-4 text-center"
        >
          <Link href="/lobby"
            className="text-sm text-gray-500 hover:text-neon-cyan font-mono transition-colors underline underline-offset-4"
          >
            Join another battle →
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
