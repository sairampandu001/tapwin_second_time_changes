'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

export default function ProfilePage() {
  const { user, token, logout, refreshUser } = useAuthStore();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!token) { router.push('/login'); return; }
    refreshUser();
  }, [token]);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setEmail((user as any).email || '');
    }
  }, [user]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put('/auth/profile', { name, email: email || undefined });
      await refreshUser();
      toast.success('Profile updated!');
      setEditing(false);
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  const winRate = user && user.total_games > 0
    ? ((user.total_wins / user.total_games) * 100).toFixed(1)
    : '0.0';

  const inputClass = "w-full bg-dark-700 border border-gray-700 focus:border-neon-cyan rounded-xl px-4 py-3 text-white focus:outline-none transition-all";

  return (
    <div className="min-h-screen bg-dark-900 bg-grid pb-20">
      <div className="glass sticky top-0 z-40 safe-top">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
          <Link href="/lobby" className="text-neon-cyan hover:opacity-80">←</Link>
          <h1 className="font-display text-xl font-bold text-white">PROFILE</h1>
          {user?.is_admin && (
            <Link href="/admin" className="ml-auto text-xs text-neon-pink font-mono border border-neon-pink/30 px-3 py-1 rounded-lg hover:bg-neon-pink/10">
              ⚡ ADMIN
            </Link>
          )}
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-5">
        {/* Avatar & name */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-3xl p-6 text-center"
        >
          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-neon-cyan to-neon-purple flex items-center justify-center text-3xl font-display font-bold text-dark-900 mx-auto mb-4">
            {(user?.name || 'P')[0].toUpperCase()}
          </div>
          <h2 className="font-display text-2xl font-bold text-white">{user?.name}</h2>
          <p className="text-gray-500 font-mono text-sm">+91 {user?.phone}</p>
        </motion.div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Games', val: user?.total_games || 0, color: 'text-neon-cyan' },
            { label: 'Wins', val: user?.total_wins || 0, color: 'text-neon-gold' },
            { label: 'Win Rate', val: `${winRate}%`, color: 'text-neon-green' },
          ].map(s => (
            <div key={s.label} className="glass rounded-2xl p-4 text-center">
              <div className={`font-display font-bold text-2xl ${s.color}`}>{s.val}</div>
              <div className="text-gray-500 text-xs font-mono mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Edit form */}
        <div className="glass rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display font-bold text-neon-cyan">ACCOUNT DETAILS</h3>
            <button onClick={() => setEditing(!editing)} className="text-xs font-mono text-gray-400 hover:text-neon-cyan">
              {editing ? 'Cancel' : '✏️ Edit'}
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs text-gray-500 font-mono mb-1 block">DISPLAY NAME</label>
              <input
                className={inputClass + (!editing ? ' opacity-50 cursor-default' : '')}
                value={name}
                onChange={e => setName(e.target.value)}
                disabled={!editing}
                placeholder="Your display name"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-mono mb-1 block">EMAIL (OPTIONAL)</label>
              <input
                type="email"
                className={inputClass + (!editing ? ' opacity-50 cursor-default' : '')}
                value={email}
                onChange={e => setEmail(e.target.value)}
                disabled={!editing}
                placeholder="For account recovery"
              />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-mono mb-1 block">PHONE</label>
              <input className={inputClass + ' opacity-50 cursor-default'} value={`+91 ${user?.phone}`} disabled />
            </div>
          </div>

          {editing && (
            <motion.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              onClick={handleSave}
              disabled={saving}
              className="btn-neon w-full mt-4 py-3 bg-neon-cyan text-dark-900 font-display font-bold rounded-xl disabled:opacity-50"
            >
              {saving ? '⏳ SAVING...' : '✓ SAVE CHANGES'}
            </motion.button>
          )}
        </div>

        {/* Quick links */}
        <div className="glass rounded-2xl overflow-hidden">
          {[
            { href: '/wallet', label: '💰 My Wallet', sub: `₹${Number(user?.wallet_balance || 0).toFixed(2)} balance` },
            { href: '/users/leaderboard', label: '🏆 Leaderboard', sub: 'Top players' },
            { href: '/terms', label: '📄 Terms & Conditions', sub: 'Legal info' },
          ].map((item, i) => (
            <Link key={item.href} href={item.href}
              className={`flex items-center justify-between px-5 py-4 hover:bg-white/5 transition-all ${i > 0 ? 'border-t border-gray-800' : ''}`}
            >
              <div>
                <p className="text-white font-medium">{item.label}</p>
                <p className="text-gray-600 text-xs font-mono">{item.sub}</p>
              </div>
              <span className="text-gray-600">→</span>
            </Link>
          ))}
        </div>

        {/* Logout */}
        <button
          onClick={() => { logout(); router.push('/'); }}
          className="w-full py-4 border border-neon-pink/30 text-neon-pink font-display font-bold rounded-2xl hover:bg-neon-pink/10 transition-all"
        >
          🚪 LOGOUT
        </button>
      </div>

      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 glass border-t border-neon-cyan/10 safe-bottom z-40">
        <div className="max-w-lg mx-auto flex items-center justify-around py-3 px-4">
          {[
            { href: '/lobby', icon: '🎮', label: 'Games' },
            { href: '/wallet', icon: '💰', label: 'Wallet' },
            { href: '/users/leaderboard', icon: '🏆', label: 'Ranks' },
            { href: '/profile', icon: '👤', label: 'Profile', active: true },
          ].map(item => (
            <Link key={item.href} href={item.href}
              className={`flex flex-col items-center gap-1 px-4 py-1 rounded-xl transition-all ${(item as any).active ? 'text-neon-cyan' : 'text-gray-500 hover:text-gray-300'}`}
            >
              <span className="text-2xl">{item.icon}</span>
              <span className="text-xs font-mono">{item.label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
