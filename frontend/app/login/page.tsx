'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

type Step = 'phone' | 'otp' | 'name';

export default function LoginPage() {
  const router = useRouter();
  const { setUser, setTokens } = useAuthStore();

  const [step, setStep]     = useState<Step>('phone');
  const [phone, setPhone]   = useState('');
  const [otp, setOtp]       = useState(['', '', '', '', '', '']);
  const [name, setName]     = useState('');
  const [loading, setLoading] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);

  /* ── helpers ─────────────────────────────────────────────────── */
  const startResend = () => {
    setResendTimer(30);
    const id = setInterval(() => {
      setResendTimer(prev => {
        if (prev <= 1) { clearInterval(id); return 0; }
        return prev - 1;
      });
    }, 1000);
  };

  const sendOTP = async () => {
    if (phone.length !== 10) return toast.error('Enter a valid 10-digit number');
    setLoading(true);
    try {
      const res = await api.post('/auth/send-otp', { phone });
      toast.success('OTP sent!');
      setStep('otp');
      startResend();
      // dev helper
      if (res.data.debug_otp) {
        toast(`Dev OTP: ${res.data.debug_otp}`, { icon: '🔑', duration: 10000 });
      }
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (val: string, idx: number) => {
    if (!/^\d*$/.test(val)) return;
    const next = [...otp];
    next[idx] = val.slice(-1);
    setOtp(next);
    if (val && idx < 5) document.getElementById(`otp-${idx + 1}`)?.focus();
    if (next.every(d => d)) verifyOTP(next.join(''));
  };

  const handleOtpKey = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'Backspace' && !otp[idx] && idx > 0) {
      document.getElementById(`otp-${idx - 1}`)?.focus();
    }
  };

  const verifyOTP = async (code?: string) => {
    const otpStr = code ?? otp.join('');
    if (otpStr.length !== 6) return toast.error('Enter the full 6-digit OTP');
    setLoading(true);
    try {
      const res = await api.post('/auth/verify-otp', { phone, otp: otpStr });
      // v2: receives accessToken + refreshToken
      setTokens(res.data.accessToken, res.data.refreshToken);
      setUser(res.data.user);

      if (res.data.isNewUser) {
        setStep('name');
      } else {
        toast.success(`Welcome back, ${res.data.user.name}! 🎮`);
        router.push('/lobby');
      }
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Invalid OTP');
      setOtp(['', '', '', '', '', '']);
      document.getElementById('otp-0')?.focus();
    } finally {
      setLoading(false);
    }
  };

  const saveName = async () => {
    if (name.trim().length < 2) return toast.error('Name must be at least 2 characters');
    setLoading(true);
    try {
      await api.put('/auth/profile', { name: name.trim() });
      toast.success(`Welcome, ${name}! Let's win! 🚀`);
      router.push('/lobby');
    } catch {
      toast.error('Failed to save name. Try again.');
    } finally {
      setLoading(false);
    }
  };

  /* ── render ─────────────────────────────────────────────────── */
  return (
    <div className="min-h-screen bg-dark-900 bg-grid flex flex-col items-center justify-center px-4 py-10">

      {/* Background glows */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/4 -left-20 w-72 h-72 bg-neon-cyan/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 -right-20 w-72 h-72 bg-neon-purple/5 rounded-full blur-3xl" />
      </div>

      {/* Logo */}
      <Link href="/" className="mb-8 select-none">
        <h1 className="font-display text-3xl font-bold text-center">
          <span className="text-white">BUCIIII</span>
          <span className="text-neon-cyan text-glow-cyan"> TAPWIN</span>
        </h1>
        <p className="text-gray-600 text-xs font-mono text-center mt-1 tracking-widest">SKILL · SPEED · WIN</p>
      </Link>

      {/* Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.93 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 22 }}
        className="glass-strong rounded-3xl p-8 w-full max-w-sm relative z-10"
      >
        <AnimatePresence mode="wait">

          {/* ── Step 1: Phone ─────────────────────────────────── */}
          {step === 'phone' && (
            <motion.div key="phone"
              initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }}
            >
              <h2 className="font-display text-3xl font-bold text-white mb-1">ENTER NUMBER</h2>
              <p className="text-gray-500 text-sm mb-7">We'll send you a one-time passcode</p>

              <div className="relative mb-5">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neon-cyan font-mono font-bold text-lg select-none">
                  +91
                </span>
                <input
                  type="tel" inputMode="numeric" maxLength={10}
                  value={phone}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  onKeyDown={e => e.key === 'Enter' && sendOTP()}
                  placeholder="XXXXXXXXXX"
                  className="w-full bg-dark-700 border border-neon-cyan/15 rounded-2xl pl-16 pr-4 py-4
                    text-white font-mono text-xl tracking-[0.2em]
                    focus:outline-none focus:border-neon-cyan focus:shadow-lg focus:shadow-neon-cyan/15
                    transition-all placeholder-gray-700"
                />
              </div>

              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={sendOTP}
                disabled={loading || phone.length !== 10}
                className="btn-neon w-full py-4 bg-neon-cyan text-dark-900 font-display font-bold text-xl
                  rounded-2xl glow-cyan transition-all hover:scale-[1.02] active:scale-[0.98]
                  disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                {loading ? '⏳ SENDING…' : 'GET OTP ⚡'}
              </motion.button>

              <p className="text-center text-gray-600 text-xs mt-4 font-mono leading-relaxed">
                By continuing you agree to our{' '}
                <Link href="/terms" className="text-neon-cyan hover:underline">Terms</Link> &amp;{' '}
                <Link href="/terms#privacy" className="text-neon-cyan hover:underline">Privacy Policy</Link>
              </p>
            </motion.div>
          )}

          {/* ── Step 2: OTP ───────────────────────────────────── */}
          {step === 'otp' && (
            <motion.div key="otp"
              initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }}
            >
              <button
                onClick={() => setStep('phone')}
                className="text-neon-cyan text-sm mb-5 flex items-center gap-1.5 hover:opacity-70 transition-opacity"
              >← Back</button>

              <h2 className="font-display text-3xl font-bold text-white mb-1">ENTER OTP</h2>
              <p className="text-gray-500 text-sm mb-1">Sent to +91 {phone}</p>
              <p className="text-neon-cyan/60 text-xs font-mono mb-7">
                Check server console for OTP (dev mode)
              </p>

              {/* 6 OTP boxes */}
              <div className="flex gap-2.5 justify-center mb-6">
                {otp.map((digit, i) => (
                  <input
                    key={i} id={`otp-${i}`}
                    type="text" inputMode="numeric" maxLength={1}
                    value={digit}
                    onChange={e => handleOtpChange(e.target.value, i)}
                    onKeyDown={e => handleOtpKey(e, i)}
                    className="w-11 h-14 text-center bg-dark-700 border border-neon-cyan/15 rounded-xl
                      text-white font-mono text-2xl font-bold
                      focus:outline-none focus:border-neon-cyan focus:shadow-md focus:shadow-neon-cyan/20
                      transition-all"
                  />
                ))}
              </div>

              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => verifyOTP()}
                disabled={loading || otp.join('').length !== 6}
                className="btn-neon w-full py-4 bg-neon-cyan text-dark-900 font-display font-bold text-xl
                  rounded-2xl glow-cyan transition-all disabled:opacity-40 disabled:cursor-not-allowed mb-4"
              >
                {loading ? '⏳ VERIFYING…' : 'VERIFY OTP ✓'}
              </motion.button>

              <div className="text-center text-sm">
                {resendTimer > 0 ? (
                  <span className="text-gray-600 font-mono">Resend in {resendTimer}s</span>
                ) : (
                  <button onClick={sendOTP} className="text-neon-cyan font-semibold hover:underline">
                    Resend OTP
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {/* ── Step 3: Name (new users) ──────────────────────── */}
          {step === 'name' && (
            <motion.div key="name"
              initial={{ opacity: 0, scale: 0.93 }} animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 220 }}
            >
              <div className="text-center text-6xl mb-4">🎮</div>
              <h2 className="font-display text-3xl font-bold text-center text-neon-cyan text-glow-cyan mb-1">
                WELCOME!
              </h2>
              <p className="text-gray-500 text-sm text-center mb-7">Choose your player name</p>

              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value.slice(0, 20))}
                onKeyDown={e => e.key === 'Enter' && saveName()}
                placeholder="Enter gamertag…"
                className="w-full bg-dark-700 border border-neon-cyan/15 rounded-2xl px-4 py-4
                  text-white text-lg text-center font-body
                  focus:outline-none focus:border-neon-cyan transition-all placeholder-gray-700 mb-5"
              />

              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={saveName}
                disabled={loading || name.trim().length < 2}
                className="btn-neon w-full py-4 bg-gradient-to-r from-neon-cyan to-neon-purple text-white
                  font-display font-bold text-xl rounded-2xl transition-all
                  hover:scale-[1.02] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {loading ? '⏳ SAVING…' : 'ENTER THE ARENA 🚀'}
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Trust badges */}
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}
        className="flex gap-5 mt-7 text-xs text-gray-700 font-mono flex-wrap justify-center"
      >
        <span>🔒 SSL Secured</span>
        <span>💳 Razorpay</span>
        <span>🛡️ RNG Certified</span>
        <span>18+ Only</span>
      </motion.div>
    </div>
  );
}
