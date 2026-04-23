'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import api from '@/lib/api';

interface Leader {
  id: string;
  name: string;
  total_wins: number;
  total_games: number;
  total_winnings: number;
  win_rate: number;
}

const medals = ['🥇', '🥈', '🥉'];

export default function LeaderboardPage() {
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/users/leaderboard')
      .then(r => setLeaders(r.data))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-dark-900 bg-grid pb-16">
      <div className="glass sticky top-0 z-40 safe-top">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
          <Link href="/lobby" className="text-neon-cyan hover:opacity-80">←</Link>
          <h1 className="font-display text-xl font-bold text-white">🏆 GLOBAL LEADERBOARD</h1>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-6">
        {/* Top 3 podium */}
        {!loading && leaders.length >= 3 && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-end justify-center gap-4 mb-8"
          >
            {/* 2nd place */}
            <div className="flex flex-col items-center flex-1">
              <div className="text-4xl mb-2">🥈</div>
              <div className="glass rounded-2xl p-3 text-center w-full border border-gray-600/40">
                <p className="font-display font-bold text-gray-200 text-sm truncate">{leaders[1]?.name}</p>
                <p className="text-neon-gold text-xs font-mono">₹{Number(leaders[1]?.total_winnings).toFixed(0)}</p>
              </div>
              <div className="h-16 w-full bg-gray-700/30 rounded-b-xl mt-1" />
            </div>

            {/* 1st place */}
            <div className="flex flex-col items-center flex-1">
              <motion.div
                animate={{ y: [0, -8, 0] }}
                transition={{ repeat: Infinity, duration: 2 }}
                className="text-5xl mb-2"
              >🥇</motion.div>
              <div className="glass rounded-2xl p-4 text-center w-full border border-neon-gold/40 glow-gold">
                <p className="font-display font-bold text-neon-gold truncate">{leaders[0]?.name}</p>
                <p className="text-neon-gold text-sm font-mono font-bold">₹{Number(leaders[0]?.total_winnings).toFixed(0)}</p>
              </div>
              <div className="h-24 w-full bg-neon-gold/10 rounded-b-xl mt-1" />
            </div>

            {/* 3rd place */}
            <div className="flex flex-col items-center flex-1">
              <div className="text-4xl mb-2">🥉</div>
              <div className="glass rounded-2xl p-3 text-center w-full border border-yellow-700/40">
                <p className="font-display font-bold text-yellow-600 text-sm truncate">{leaders[2]?.name}</p>
                <p className="text-neon-gold text-xs font-mono">₹{Number(leaders[2]?.total_winnings).toFixed(0)}</p>
              </div>
              <div className="h-10 w-full bg-yellow-900/20 rounded-b-xl mt-1" />
            </div>
          </motion.div>
        )}

        {/* Full list */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="glass rounded-2xl h-16 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {leaders.map((leader, i) => (
              <motion.div
                key={leader.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.04 }}
                className={`glass rounded-2xl p-4 flex items-center gap-4 ${i < 3 ? 'border border-neon-gold/20' : ''}`}
              >
                <span className="font-display text-2xl w-10 text-center shrink-0">
                  {i < 3 ? medals[i] : <span className="text-gray-500 text-lg font-bold">#{i + 1}</span>}
                </span>

                <div className="flex-1 min-w-0">
                  <p className="font-display font-bold text-white truncate">{leader.name}</p>
                  <p className="text-gray-500 text-xs font-mono">
                    {leader.total_wins}W / {leader.total_games}G · {leader.win_rate}% win rate
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-display font-bold text-neon-gold text-sm">
                    ₹{Number(leader.total_winnings).toLocaleString('en-IN')}
                  </p>
                  <p className="text-gray-600 text-xs font-mono">total won</p>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
