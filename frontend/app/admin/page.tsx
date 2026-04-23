'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

interface DashStats {
  total_users: number;
  new_users_today: number;
  total_games: number;
  live_games: number;
  total_deposits: number;
  total_withdrawals: number;
  active_questions: number;
  platform_revenue: number;
}

interface AdminGame {
  id: string;
  title: string;
  status: string;
  entry_fee: number;
  prize_pool: number;
  participant_count: number;
  starts_at: string;
}

export default function AdminPage() {
  const { user, token } = useAuthStore();
  const router = useRouter();

  const [stats, setStats] = useState<DashStats | null>(null);
  const [games, setGames] = useState<AdminGame[]>([]);
  const [tab, setTab] = useState<'dashboard' | 'games' | 'questions' | 'users'>('dashboard');
  const [loading, setLoading] = useState(true);

  // New game form
  const [newGame, setNewGame] = useState({ title: '', entry_fee: 50, max_players: 100, starts_at: '' });
  // New question form
  const [newQ, setNewQ] = useState({ question_text: '', option_a: '', option_b: '', option_c: '', option_d: '', correct_option: 'A', category: 'general', difficulty: 'medium' });

  useEffect(() => {
    if (!token) { router.push('/login'); return; }
    if (user && !user.is_admin) { router.push('/lobby'); return; }
    loadData();
  }, [token, user]);

  const loadData = async () => {
    try {
      const [statsRes, gamesRes] = await Promise.all([
        api.get('/admin/dashboard'),
        api.get('/admin/games'),
      ]);
      setStats(statsRes.data);
      setGames(gamesRes.data);
    } catch (e: any) {
      if (e.response?.status === 403) router.push('/lobby');
    } finally {
      setLoading(false);
    }
  };

  const createGame = async () => {
    if (!newGame.title || !newGame.starts_at) return toast.error('Fill all fields');
    try {
      await api.post('/admin/games', newGame);
      toast.success('Game created!');
      loadData();
      setNewGame({ title: '', entry_fee: 50, max_players: 100, starts_at: '' });
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed');
    }
  };

  const startGame = async (id: string) => {
    try {
      await api.post(`/admin/games/${id}/start`);
      toast.success('Game started! 🚀');
      loadData();
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed to start');
    }
  };

  const endGame = async (id: string) => {
    if (!confirm('End this game and distribute prizes?')) return;
    try {
      await api.post(`/admin/games/${id}/end`);
      toast.success('Game ended! Prizes distributed.');
      loadData();
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed to end');
    }
  };

  const addQuestion = async () => {
    if (!newQ.question_text || !newQ.option_a || !newQ.option_b || !newQ.option_c || !newQ.option_d) {
      return toast.error('Fill all question fields');
    }
    try {
      await api.post('/admin/questions', newQ);
      toast.success('Question added!');
      setNewQ({ question_text: '', option_a: '', option_b: '', option_c: '', option_d: '', correct_option: 'A', category: 'general', difficulty: 'medium' });
      loadData();
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed');
    }
  };

  const inputClass = "w-full bg-dark-700 border border-gray-700 focus:border-neon-cyan rounded-xl px-4 py-3 text-white text-sm focus:outline-none transition-all placeholder-gray-600";

  if (loading) return (
    <div className="min-h-screen bg-dark-900 flex items-center justify-center">
      <p className="text-neon-cyan font-display text-xl animate-pulse">LOADING ADMIN...</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-dark-900 bg-grid pb-10">
      {/* Header */}
      <div className="glass sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div>
            <h1 className="font-display text-xl font-bold text-neon-cyan">⚡ ADMIN PANEL</h1>
            <p className="text-gray-500 text-xs font-mono">Buciiii TapWin Control Center</p>
          </div>
          <Link href="/lobby" className="text-sm text-gray-400 hover:text-neon-cyan">← Back to Lobby</Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="max-w-5xl mx-auto px-4 py-4">
        <div className="flex glass rounded-2xl p-1 gap-1 mb-6 flex-wrap">
          {(['dashboard', 'games', 'questions', 'users'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`flex-1 py-2.5 rounded-xl font-display font-bold text-xs uppercase min-w-[80px] transition-all ${tab === t ? 'bg-neon-cyan text-dark-900' : 'text-gray-400 hover:text-white'}`}
            >
              {t === 'dashboard' ? '📊 Stats' : t === 'games' ? '🎮 Games' : t === 'questions' ? '❓ Q&A' : '👥 Users'}
            </button>
          ))}
        </div>

        {/* DASHBOARD */}
        {tab === 'dashboard' && stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total Users', val: Number(stats.total_users).toLocaleString(), sub: `+${stats.new_users_today} today`, color: 'text-neon-cyan' },
              { label: 'Total Games', val: stats.total_games, sub: `${stats.live_games} LIVE`, color: 'text-neon-purple' },
              { label: 'Total Deposits', val: `₹${(Number(stats.total_deposits)/1000).toFixed(1)}K`, sub: '', color: 'text-neon-gold' },
              { label: 'Platform Revenue', val: `₹${(Number(stats.platform_revenue)/1000).toFixed(1)}K`, sub: '2% of prize pools', color: 'text-neon-green' },
              { label: 'Active Questions', val: stats.active_questions, sub: '', color: 'text-neon-pink' },
              { label: 'Total Withdrawals', val: `₹${(Number(stats.total_withdrawals)/1000).toFixed(1)}K`, sub: '', color: 'text-gray-300' },
            ].map(s => (
              <motion.div key={s.label} className="glass rounded-2xl p-4 text-center">
                <div className={`font-display text-2xl font-bold ${s.color}`}>{s.val}</div>
                <div className="text-gray-400 text-xs font-mono mt-1">{s.label}</div>
                {s.sub && <div className="text-gray-600 text-xs mt-0.5">{s.sub}</div>}
              </motion.div>
            ))}
          </div>
        )}

        {/* GAMES */}
        {tab === 'games' && (
          <div className="space-y-6">
            {/* Create game form */}
            <div className="glass rounded-2xl p-5">
              <h3 className="font-display text-lg font-bold text-neon-cyan mb-4">➕ Create New Game</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <input className={inputClass} placeholder="Game Title" value={newGame.title} onChange={e => setNewGame({ ...newGame, title: e.target.value })} />
                <input className={inputClass} type="number" placeholder="Entry Fee (₹)" value={newGame.entry_fee} onChange={e => setNewGame({ ...newGame, entry_fee: Number(e.target.value) })} />
                <input className={inputClass} type="number" placeholder="Max Players" value={newGame.max_players} onChange={e => setNewGame({ ...newGame, max_players: Number(e.target.value) })} />
                <input className={inputClass} type="datetime-local" value={newGame.starts_at} onChange={e => setNewGame({ ...newGame, starts_at: e.target.value })} />
              </div>
              <button onClick={createGame} className="mt-4 btn-neon px-6 py-3 bg-neon-cyan text-dark-900 font-display font-bold rounded-xl hover:scale-[1.02] transition-all">
                CREATE GAME
              </button>
            </div>

            {/* Games list */}
            <div className="space-y-3">
              {games.map(g => (
                <div key={g.id} className="glass rounded-2xl p-4 flex flex-col md:flex-row md:items-center gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-display font-bold text-white">{g.title}</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-mono ${g.status === 'LIVE' ? 'text-neon-green bg-neon-green/10' : g.status === 'ENDED' ? 'text-gray-500 bg-gray-800' : 'text-neon-cyan bg-neon-cyan/10'}`}>
                        {g.status}
                      </span>
                    </div>
                    <div className="text-gray-500 text-xs font-mono">
                      ₹{g.entry_fee} entry • {g.participant_count} players • Pool: ₹{Number(g.prize_pool).toFixed(0)}
                    </div>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {g.status === 'WAITING' && (
                      <button onClick={() => startGame(g.id)} className="px-4 py-2 bg-neon-green text-dark-900 font-display font-bold text-sm rounded-xl hover:opacity-90">
                        ▶ START
                      </button>
                    )}
                    {g.status === 'LIVE' && (
                      <button onClick={() => endGame(g.id)} className="px-4 py-2 bg-neon-pink text-white font-display font-bold text-sm rounded-xl hover:opacity-90">
                        ■ END
                      </button>
                    )}
                    <Link href={`/results/${g.id}`} className="px-4 py-2 border border-gray-700 text-gray-400 font-display font-bold text-sm rounded-xl hover:border-neon-cyan hover:text-neon-cyan transition-all">
                      📊 Results
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* QUESTIONS */}
        {tab === 'questions' && (
          <div className="glass rounded-2xl p-5">
            <h3 className="font-display text-lg font-bold text-neon-cyan mb-4">➕ Add Question</h3>
            <div className="space-y-3">
              <textarea className={`${inputClass} min-h-[80px] resize-none`} placeholder="Question text..." value={newQ.question_text} onChange={e => setNewQ({ ...newQ, question_text: e.target.value })} />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {['A', 'B', 'C', 'D'].map(opt => (
                  <div key={opt} className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neon-cyan font-bold text-sm">{opt}.</span>
                    <input className={`${inputClass} pl-8`} placeholder={`Option ${opt}`}
                      value={newQ[`option_${opt.toLowerCase()}` as keyof typeof newQ]}
                      onChange={e => setNewQ({ ...newQ, [`option_${opt.toLowerCase()}`]: e.target.value })}
                    />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-gray-400 text-xs font-mono mb-1 block">CORRECT OPTION</label>
                  <select className={inputClass} value={newQ.correct_option} onChange={e => setNewQ({ ...newQ, correct_option: e.target.value })}>
                    {['A', 'B', 'C', 'D'].map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-gray-400 text-xs font-mono mb-1 block">CATEGORY</label>
                  <select className={inputClass} value={newQ.category} onChange={e => setNewQ({ ...newQ, category: e.target.value })}>
                    {['general', 'science', 'sports', 'bollywood', 'history', 'geography', 'tech'].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-gray-400 text-xs font-mono mb-1 block">DIFFICULTY</label>
                  <select className={inputClass} value={newQ.difficulty} onChange={e => setNewQ({ ...newQ, difficulty: e.target.value })}>
                    {['easy', 'medium', 'hard'].map(d => <option key={d}>{d}</option>)}
                  </select>
                </div>
              </div>
              <button onClick={addQuestion} className="btn-neon w-full py-3 bg-neon-cyan text-dark-900 font-display font-bold text-lg rounded-xl hover:scale-[1.01] transition-all">
                ADD QUESTION ✓
              </button>
            </div>
          </div>
        )}

        {/* USERS placeholder */}
        {tab === 'users' && (
          <div className="glass rounded-2xl p-8 text-center text-gray-400">
            <p className="text-4xl mb-4">👥</p>
            <p>User management table loads here. Search, view profiles, block/unblock users.</p>
            <p className="text-xs font-mono mt-2 text-gray-600">GET /api/admin/users • PATCH /api/admin/users/:id/block</p>
          </div>
        )}
      </div>
    </div>
  );
}
