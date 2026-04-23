'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { getSocket } from '@/lib/socket';
import { formatDistanceToNow } from 'date-fns';

interface Game {
  id: string;
  title: string;
  entry_fee: number;
  prize_pool: number;
  max_players: number;
  current_players: number;
  status: 'WAITING' | 'PAYMENT' | 'LIVE' | 'ENDED';
  starts_at: string;
  participant_count: number;
}

function GameCard({ game, onJoin, joining }: { game: Game; onJoin: (id: string) => void; joining: boolean }) {
  const fillPct = Math.min(100, (game.participant_count / game.max_players) * 100);
  const isLive = game.status === 'LIVE';
  const isFull = game.participant_count >= game.max_players;

  const statusColor = {
    WAITING: 'text-neon-cyan border-neon-cyan/40',
    PAYMENT: 'text-neon-gold border-neon-gold/40',
    LIVE: 'text-neon-green border-neon-green/40',
    ENDED: 'text-gray-500 border-gray-700',
  }[game.status];

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      whileHover={{ scale: 1.01 }}
      className="glass rounded-2xl p-5 relative overflow-hidden group"
    >
      {isLive && (
        <div className="absolute inset-0 border border-neon-green/30 rounded-2xl pointer-events-none">
          <div className="absolute inset-0 bg-neon-green/3 animate-pulse" />
        </div>
      )}

      {/* Header row */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0 pr-3">
          <h3 className="font-display font-bold text-lg text-white truncate">{game.title}</h3>
          <p className="text-gray-500 text-xs font-mono mt-0.5">
            {game.starts_at ? formatDistanceToNow(new Date(game.starts_at), { addSuffix: true }) : '—'}
          </p>
        </div>
        <span className={`shrink-0 px-3 py-1 rounded-full border text-xs font-mono font-bold uppercase ${statusColor}`}>
          {isLive && <span className="inline-block w-1.5 h-1.5 bg-neon-green rounded-full mr-1 live-indicator" />}
          {game.status}
        </span>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3 mb-4 text-center">
        <div>
          <div className="text-neon-gold font-display font-bold text-xl">₹{game.entry_fee}</div>
          <div className="text-gray-500 text-xs font-mono">ENTRY</div>
        </div>
        <div>
          <div className="text-neon-cyan font-display font-bold text-xl">₹{Number(game.prize_pool).toLocaleString('en-IN')}</div>
          <div className="text-gray-500 text-xs font-mono">PRIZE POOL</div>
        </div>
        <div>
          <div className="text-white font-display font-bold text-xl">{game.participant_count}<span className="text-gray-500 text-sm">/{game.max_players}</span></div>
          <div className="text-gray-500 text-xs font-mono">PLAYERS</div>
        </div>
      </div>

      {/* Fill bar */}
      <div className="h-1.5 bg-dark-700 rounded-full overflow-hidden mb-4">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${fillPct}%` }}
          className={`h-full rounded-full ${fillPct > 80 ? 'bg-neon-pink' : 'bg-neon-cyan'}`}
        />
      </div>

      {/* Join button */}
      {game.status !== 'ENDED' && (
        <button
          onClick={() => onJoin(game.id)}
          disabled={joining || isFull || game.status === 'ENDED'}
          className={`btn-neon w-full py-3 rounded-xl font-display font-bold text-base transition-all
            ${isLive ? 'bg-neon-green text-dark-900 hover:shadow-neon-green/30' :
              isFull ? 'bg-gray-800 text-gray-500 cursor-not-allowed' :
              'bg-neon-cyan text-dark-900 hover:shadow-neon-cyan/30'} 
            hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {joining ? '⏳ JOINING...' : isFull ? '❌ FULL' : isLive ? '⚡ JOIN NOW' : '🎮 JOIN BATTLE'}
        </button>
      )}
    </motion.div>
  );
}

export default function LobbyPage() {
  const { user, token, refreshUser } = useAuthStore();
  const router = useRouter();

  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState(0);

  useEffect(() => {
    if (!token) { router.push('/login'); return; }
    refreshUser();
  }, [token]);

  const fetchGames = useCallback(async () => {
    try {
      const res = await api.get('/games');
      setGames(res.data);
      setLiveCount(res.data.filter((g: Game) => g.status === 'LIVE').length);
    } catch {
      toast.error('Failed to load games');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGames();
    const interval = setInterval(fetchGames, 10000);

    // Socket connection for real-time updates
    const socket = getSocket(token || undefined);
    socket.on('game_status_change', ({ gameId, status }) => {
      setGames(prev => prev.map(g => g.id === gameId ? { ...g, status } : g));
      if (status === 'LIVE') toast('🎮 A game just went LIVE!', { icon: '⚡' });
    });

    return () => {
      clearInterval(interval);
      socket.off('game_status_change');
    };
  }, [fetchGames, token]);

  const handleJoin = async (gameId: string) => {
    if (!user) return router.push('/login');
    if (user.wallet_balance < 50) {
      toast.error('Insufficient balance! Add money to your wallet first.');
      router.push('/wallet');
      return;
    }

    setJoining(gameId);
    try {
      await api.post(`/games/${gameId}/join`);
      toast.success('Joined! Entering quiz arena... 🚀');
      await refreshUser();
      router.push(`/quiz/${gameId}`);
    } catch (e: any) {
      const msg = e.response?.data?.error || 'Failed to join game';
      toast.error(msg);
      if (msg.includes('balance')) router.push('/wallet');
    } finally {
      setJoining(null);
    }
  };

  return (
    <div className="min-h-screen bg-dark-900 bg-grid">
      {/* Top bar */}
      <div className="glass safe-top sticky top-0 z-40">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link href="/" className="font-display text-lg font-bold">
            <span className="text-white">TAP</span><span className="text-neon-cyan">WIN</span>
          </Link>

          <div className="flex items-center gap-3">
            {liveCount > 0 && (
              <motion.span
                animate={{ scale: [1, 1.05, 1] }}
                transition={{ repeat: Infinity, duration: 2 }}
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-neon-green/10 border border-neon-green/30 text-neon-green text-xs font-mono"
              >
                <span className="w-1.5 h-1.5 bg-neon-green rounded-full live-indicator" />
                {liveCount} LIVE
              </motion.span>
            )}

            <Link href="/wallet" className="flex items-center gap-2 glass px-3 py-2 rounded-xl text-sm">
              <span className="text-neon-gold">₹</span>
              <span className="font-display font-bold text-neon-gold">{Number(user?.wallet_balance || 0).toFixed(0)}</span>
            </Link>

            <Link href="/wallet" className="w-9 h-9 rounded-xl bg-neon-cyan/10 border border-neon-cyan/20 flex items-center justify-center text-neon-cyan text-lg hover:bg-neon-cyan/20 transition-all">
              +
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6">
        {/* Welcome banner */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <h1 className="font-display text-2xl font-bold text-white">
            Hey, <span className="text-neon-cyan">{user?.name || 'Player'}</span> 👾
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            {games.length > 0 ? `${games.length} battles available. Choose your arena.` : 'No active games right now. Check back soon!'}
          </p>
        </motion.div>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          {[
            { label: 'Games Played', val: user?.total_games || 0, color: 'text-neon-cyan' },
            { label: 'Total Wins', val: user?.total_wins || 0, color: 'text-neon-gold' },
            { label: 'Balance', val: `₹${Number(user?.wallet_balance || 0).toFixed(0)}`, color: 'text-neon-green' },
          ].map(s => (
            <div key={s.label} className="glass rounded-xl p-3 text-center">
              <div className={`font-display font-bold text-lg ${s.color}`}>{s.val}</div>
              <div className="text-gray-500 text-xs font-mono">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Games list */}
        {loading ? (
          <div className="space-y-4">
            {[1,2,3].map(i => (
              <div key={i} className="glass rounded-2xl h-48 animate-pulse" />
            ))}
          </div>
        ) : games.length === 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center py-20"
          >
            <div className="text-6xl mb-4">🎮</div>
            <h3 className="font-display text-2xl font-bold text-gray-400 mb-2">No Active Games</h3>
            <p className="text-gray-600 text-sm">New games are added regularly. Come back soon!</p>
          </motion.div>
        ) : (
          <AnimatePresence mode="popLayout">
            <div className="space-y-4">
              {games.map(game => (
                <GameCard
                  key={game.id}
                  game={game}
                  onJoin={handleJoin}
                  joining={joining === game.id}
                />
              ))}
            </div>
          </AnimatePresence>
        )}

        {/* Bottom nav */}
        <nav className="fixed bottom-0 left-0 right-0 glass border-t border-neon-cyan/10 safe-bottom z-40">
          <div className="max-w-2xl mx-auto flex items-center justify-around py-3 px-4">
            {[
              { href: '/lobby', icon: '🎮', label: 'Games', active: true },
              { href: '/wallet', icon: '💰', label: 'Wallet', active: false },
              { href: '/users/leaderboard', icon: '🏆', label: 'Ranks', active: false },
              { href: '/profile', icon: '👤', label: 'Profile', active: false },
            ].map(item => (
              <Link key={item.href} href={item.href}
                className={`flex flex-col items-center gap-1 px-4 py-1 rounded-xl transition-all ${item.active ? 'text-neon-cyan' : 'text-gray-500 hover:text-gray-300'}`}
              >
                <span className="text-2xl">{item.icon}</span>
                <span className="text-xs font-mono">{item.label}</span>
              </Link>
            ))}
          </div>
        </nav>

        <div className="h-20" />
      </div>
    </div>
  );
}
