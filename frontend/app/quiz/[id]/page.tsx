'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter, useParams } from 'next/navigation';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { getSocket } from '@/lib/socket';
import { useGameAudio } from '@/hooks/useGameAudio';

interface Question {
  id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  category: string;
  difficulty: string;
  difficulty_weight: number;
}

interface Answer {
  questionId: string;
  selectedOption: string | null;
  timeTakenMs: number;
}

const OPTIONS = ['A', 'B', 'C', 'D'] as const;
const OPTION_KEYS: Record<string, keyof Question> = {
  A: 'option_a', B: 'option_b', C: 'option_c', D: 'option_d',
};
const COLORS = [
  { border: 'border-neon-cyan/25',   active: 'border-neon-cyan   bg-neon-cyan/10',   label: 'text-neon-cyan'   },
  { border: 'border-neon-purple/25', active: 'border-neon-purple bg-neon-purple/10', label: 'text-neon-purple' },
  { border: 'border-neon-pink/25',   active: 'border-neon-pink   bg-neon-pink/10',   label: 'text-neon-pink'   },
  { border: 'border-neon-gold/25',   active: 'border-neon-gold   bg-neon-gold/10',   label: 'text-neon-gold'   },
];
const DIFF_COLOR: Record<string, string> = {
  easy: 'text-neon-green border-neon-green/30 bg-neon-green/5',
  medium: 'text-neon-gold border-neon-gold/30 bg-neon-gold/5',
  hard: 'text-neon-pink border-neon-pink/30 bg-neon-pink/5',
};
const MIN_ANSWER_MS = 300; // anti-bot threshold

/* ── Circular countdown timer ─────────────────────────────────────── */
function CircularTimer({ remaining, total }: { remaining: number; total: number }) {
  const r = 36;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - remaining / total);
  const color = remaining <= 5 ? '#FF006E' : remaining <= 15 ? '#FFD700' : '#00FFE0';
  const urgent = remaining <= 10;

  return (
    <motion.div
      animate={urgent ? { scale: [1, 1.06, 1] } : { scale: 1 }}
      transition={{ repeat: urgent ? Infinity : 0, duration: 0.5 }}
      className="relative w-[88px] h-[88px] flex items-center justify-center shrink-0"
    >
      <svg width="88" height="88" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="6" />
        <circle
          cx="44" cy="44" r={r} fill="none"
          stroke={color} strokeWidth="6"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{
            transition: 'stroke-dashoffset 0.92s linear, stroke 0.3s ease',
            filter: `drop-shadow(0 0 8px ${color}55)`,
          }}
        />
      </svg>
      <div className="relative z-10 text-center select-none">
        <span className="font-display font-bold text-2xl leading-none" style={{ color }}>{remaining}</span>
        <p className="text-[10px] text-gray-600 font-mono leading-none mt-0.5">SEC</p>
      </div>
    </motion.div>
  );
}

/* ── Waiting for game ─────────────────────────────────────────────── */
function WaitingScreen() {
  return (
    <div className="quiz-screen bg-dark-900 bg-grid flex flex-col items-center justify-center px-6 text-center">
      <motion.div
        animate={{ rotate: [0, 5, -5, 0], scale: [1, 1.06, 1] }}
        transition={{ repeat: Infinity, duration: 2.5 }}
        className="text-7xl mb-6"
      >⏳</motion.div>
      <h2 className="font-display text-3xl font-bold text-neon-cyan text-glow-cyan mb-3">
        WAITING FOR HOST
      </h2>
      <p className="text-gray-400 text-sm max-w-[260px] leading-relaxed mb-10">
        The host will start the game shortly. <span className="text-neon-pink font-semibold">Stay on this screen</span> — tab switching is monitored!
      </p>
      <div className="flex gap-3">
        {[0, 1, 2].map(i => (
          <motion.div key={i}
            className="w-2.5 h-2.5 rounded-full bg-neon-cyan"
            animate={{ scale: [1, 1.6, 1], opacity: [0.3, 1, 0.3] }}
            transition={{ repeat: Infinity, duration: 1.2, delay: i * 0.22 }}
          />
        ))}
      </div>
    </div>
  );
}

/* ── Main quiz page ───────────────────────────────────────────────── */
export default function QuizPage() {
  const { id: gameId } = useParams() as { id: string };
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const { play, vibrate, playAndVibrate } = useGameAudio();

  const [questions, setQuestions]     = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx]   = useState(0);
  const [answers, setAnswers]         = useState<Answer[]>([]);
  const [selected, setSelected]       = useState<string | null>(null);
  const [timeLeft, setTimeLeft]       = useState(60);
  const [started, setStarted]         = useState(false);
  const [loading, setLoading]         = useState(true);
  const [submitting, setSubmitting]   = useState(false);
  const [gameStatus, setGameStatus]   = useState('WAITING');
  const [muted, setMuted]             = useState(false);
  const [suspiciousClicks, setSuspiciousClicks] = useState(0);

  const startTimeRef        = useRef(0);
  const questionStartRef    = useRef(0);
  const timerRef            = useRef<NodeJS.Timeout | null>(null);
  const tabWarningCount     = useRef(0);

  /* anti-cheat: tab visibility */
  useEffect(() => {
    const handler = () => {
      if (document.hidden && started && !submitting) {
        tabWarningCount.current += 1;
        playAndVibrate('wrong', [150, 80, 150]);
        toast.error(`⚠️ Tab switch #${tabWarningCount.current} detected!`, { duration: 3500 });
        getSocket(accessToken || undefined).emit('tab_hidden', { gameId });
      }
    };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [started, submitting, gameId, accessToken, playAndVibrate]);

  /* anti-cheat: block inspect / copy */
  useEffect(() => {
    const block = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', block);
    document.addEventListener('copy', block);
    document.addEventListener('cut', block);
    return () => {
      document.removeEventListener('contextmenu', block);
      document.removeEventListener('copy', block);
      document.removeEventListener('cut', block);
    };
  }, []);

  /* socket: wait for game_started */
  useEffect(() => {
    if (!accessToken) { router.push('/login'); return; }
    const socket = getSocket(accessToken);
    socket.emit('join_game', gameId);

    socket.on('game_started', () => {
      setGameStatus('LIVE');
      loadQuestions();
    });

    api.get(`/games/${gameId}`)
      .then(r => {
        setGameStatus(r.data.status);
        if (r.data.status === 'LIVE')  loadQuestions();
        if (r.data.status === 'ENDED') router.push(`/results/${gameId}`);
      })
      .catch(() => {});

    return () => {
      socket.off('game_started');
      socket.emit('leave_game', gameId);
    };
  }, [gameId, accessToken]);

  const loadQuestions = async () => {
    try {
      const res = await api.get(`/quiz/${gameId}/questions`);
      setQuestions(res.data);
      setAnswers(res.data.map((q: Question) => ({
        questionId: q.id, selectedOption: null, timeTakenMs: 0,
      })));
      setLoading(false);
      /* small countdown before quiz starts */
      setTimeout(() => {
        setStarted(true);
        startTimeRef.current     = Date.now();
        questionStartRef.current = Date.now();
        if (!muted) play('submit');
      }, 500);
    } catch (e: any) {
      const msg = e.response?.data?.error || 'Failed to load questions';
      toast.error(msg);
      if (msg.includes('submitted')) router.push(`/results/${gameId}`);
    }
  };

  /* global 60 s countdown */
  useEffect(() => {
    if (!started) return;
    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (!muted && prev <= 10) play('tick');
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          handleAutoSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current!);
  }, [started, muted]);

  const handleSelect = (opt: string) => {
    if (submitting) return;
    const elapsed = Date.now() - questionStartRef.current;
    if (elapsed < MIN_ANSWER_MS) setSuspiciousClicks(n => n + 1);
    setSelected(opt);
    if (!muted) play('tap');
    vibrate(25);
  };

  const commitAndAdvance = useCallback(() => {
    if (submitting) return;
    const timeTaken = Date.now() - questionStartRef.current;
    const next = [...answers];
    next[currentIdx] = { ...next[currentIdx], selectedOption: selected, timeTakenMs: timeTaken };
    setAnswers(next);

    if (!muted) play('submit');

    if (currentIdx < questions.length - 1) {
      setCurrentIdx(i => i + 1);
      setSelected(null);
      questionStartRef.current = Date.now();
    } else {
      submitAnswers(next);
    }
  }, [submitting, answers, currentIdx, selected, questions.length, muted]);

  const handleAutoSubmit = () => {
    const timeTaken = Date.now() - questionStartRef.current;
    const final = [...answers];
    final[currentIdx] = { ...final[currentIdx], timeTakenMs: timeTaken };
    submitAnswers(final);
  };

  const submitAnswers = async (finalAnswers: Answer[]) => {
    if (submitting) return;
    setSubmitting(true);
    clearInterval(timerRef.current!);
    if (!muted) play('win');
    vibrate([80, 40, 80, 40, 180]);

    try {
      await api.post(`/quiz/${gameId}/submit`, {
        answers:        finalAnswers,
        totalTimeTaken: Date.now() - startTimeRef.current,
        tabWarnings:    tabWarningCount.current,
        suspiciousClicks,
      });
      toast.success('✅ Answers submitted!');
      router.push(`/results/${gameId}`);
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Submission failed');
      router.push(`/results/${gameId}`);
    }
  };

  /* ── render states ─────────────────────────────────────────────── */
  if (gameStatus === 'WAITING' || gameStatus === 'PAYMENT') return <WaitingScreen />;

  if (loading) {
    return (
      <div className="quiz-screen bg-dark-900 flex items-center justify-center">
        <div className="text-center">
          <motion.div
            className="text-6xl mb-4"
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 0.7, ease: 'linear' }}
          >⚡</motion.div>
          <p className="font-display text-xl text-neon-cyan animate-pulse">LOADING ARENA…</p>
        </div>
      </div>
    );
  }

  const q = questions[currentIdx];
  if (!q) return null;

  const isLast = currentIdx === questions.length - 1;
  const diffClass = DIFF_COLOR[q.difficulty] || 'text-gray-400 border-gray-700';
  const answeredCount = answers.filter(a => a.selectedOption).length;

  return (
    <div className="quiz-screen bg-dark-900 no-select" style={{ touchAction: 'manipulation' }}>

      {/* Progress bar */}
      <div className="h-[3px] bg-dark-700">
        <motion.div
          animate={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
          transition={{ duration: 0.3 }}
          className="h-full bg-gradient-to-r from-neon-cyan via-neon-purple to-neon-pink"
        />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 safe-top">
        {/* Question counter */}
        <div className="flex flex-col gap-0.5">
          <div className="flex items-baseline gap-1">
            <span className="font-display font-bold text-xl text-white">{currentIdx + 1}</span>
            <span className="text-gray-600 text-sm font-mono">/ {questions.length}</span>
          </div>
          <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${diffClass}`}>
            {q.difficulty}
          </span>
        </div>

        <CircularTimer remaining={timeLeft} total={60} />

        {/* Score + mute */}
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-baseline gap-1">
            <span className="font-display font-bold text-neon-gold text-xl">{answeredCount}</span>
            <span className="text-gray-600 text-sm font-mono">/ {questions.length}</span>
          </div>
          <button
            onClick={() => setMuted(m => !m)}
            className="text-gray-600 hover:text-gray-400 text-sm transition-colors"
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {/* Category tag */}
      <div className="px-4 mb-2">
        <span className="inline-block px-2 py-0.5 bg-neon-purple/10 border border-neon-purple/20 rounded text-neon-purple text-[11px] font-mono uppercase tracking-wider">
          {q.category}
        </span>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={q.id}
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -28 }}
          transition={{ duration: 0.16 }}
          className="flex flex-col flex-1 px-4 overflow-hidden"
        >
          {/* Question box */}
          <div className="glass rounded-2xl p-5 mb-4 flex items-center justify-center min-h-[96px]">
            <p className="text-white font-body text-base md:text-lg leading-relaxed text-center">
              {q.question_text}
            </p>
          </div>

          {/* Answer options */}
          <div className="space-y-2.5 flex-1">
            {OPTIONS.map((opt, i) => {
              const text      = q[OPTION_KEYS[opt]] as string;
              const isSelected = selected === opt;
              const col        = COLORS[i];

              return (
                <motion.button
                  key={opt}
                  whileTap={{ scale: 0.975, x: 6 }}
                  onClick={() => handleSelect(opt)}
                  className={`option-btn w-full py-3.5 px-4 flex items-center gap-3.5 transition-all duration-150
                    ${isSelected ? col.active : col.border}`}
                >
                  {/* Option label */}
                  <span className={`shrink-0 w-9 h-9 rounded-xl border-2 flex items-center justify-center
                    font-display font-bold text-base transition-all duration-150
                    ${col.label}
                    ${isSelected ? 'border-current bg-current/15' : 'border-current/30'}`}>
                    {opt}
                  </span>

                  {/* Option text */}
                  <span className="flex-1 text-white font-body text-sm md:text-base leading-snug text-left">
                    {text}
                  </span>

                  {/* Checkmark */}
                  {isSelected && (
                    <motion.span
                      initial={{ scale: 0, rotate: -30 }}
                      animate={{ scale: 1, rotate: 0 }}
                      className={`shrink-0 text-xl ${col.label}`}
                    >✓</motion.span>
                  )}
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Footer CTA */}
      <div className="px-4 py-3 safe-bottom">
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={commitAndAdvance}
          disabled={submitting}
          className={`btn-neon w-full py-4 rounded-2xl font-display font-bold text-xl transition-all duration-200
            ${selected
              ? 'bg-neon-cyan text-dark-900 glow-cyan shadow-lg shadow-neon-cyan/20'
              : 'bg-dark-700 text-gray-600 border border-gray-800 cursor-default'
            } disabled:opacity-40`}
        >
          {submitting     ? '⏳ SUBMITTING…' :
           !selected      ? 'TAP AN ANSWER ↑' :
           isLast         ? '🏁 SUBMIT ALL ANSWERS' :
                            `NEXT  →`}
        </motion.button>

        {/* Skip (only when nothing selected and not last) */}
        {!selected && !isLast && !submitting && (
          <button
            onClick={commitAndAdvance}
            className="w-full text-center text-xs text-gray-700 font-mono py-2 hover:text-gray-500 transition-colors"
          >
            skip this question →
          </button>
        )}
      </div>
    </div>
  );
}
