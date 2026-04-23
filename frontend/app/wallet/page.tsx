'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

interface Transaction {
  id: string;
  type: string;
  amount: number;
  status: string;
  note: string;
  created_at: string;
}

const DEPOSIT_AMOUNTS = [50, 100, 200, 500, 1000, 2000];

const txIcon = (type: string) => ({
  DEPOSIT: '⬇️', WITHDRAWAL: '⬆️', GAME_ENTRY: '🎮', GAME_WIN: '🏆', REFUND: '↩️', PLATFORM_FEE: '🏦'
}[type] || '💸');

const txColor = (type: string) => {
  if (['DEPOSIT', 'GAME_WIN', 'REFUND'].includes(type)) return 'text-neon-green';
  return 'text-neon-pink';
};

const txSign = (type: string) => ['DEPOSIT', 'GAME_WIN', 'REFUND'].includes(type) ? '+' : '-';

declare global { interface Window { Razorpay: any; } }

export default function WalletPage() {
  const { user, token, refreshUser } = useAuthStore();
  const router = useRouter();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [depositAmount, setDepositAmount] = useState(200);
  const [customAmount, setCustomAmount] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [upiId, setUpiId] = useState('');
  const [tab, setTab] = useState<'deposit' | 'withdraw' | 'history'>('deposit');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!token) { router.push('/login'); return; }
    loadTransactions();
    refreshUser();

    // Load Razorpay script
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    document.body.appendChild(script);
    return () => { document.body.removeChild(script); };
  }, [token]);

  const loadTransactions = async () => {
    try {
      const res = await api.get('/wallet/transactions?limit=30');
      setTransactions(res.data.transactions);
    } catch {}
    finally { setLoading(false); }
  };

  const handleDeposit = async () => {
    const amount = customAmount ? parseInt(customAmount) : depositAmount;
    if (!amount || amount < 50) return toast.error('Minimum deposit is ₹50');
    if (amount > 50000) return toast.error('Maximum deposit is ₹50,000');

    setProcessing(true);
    try {
      const orderRes = await api.post('/payment/create-order', { amount });
      const { orderId, amount: rzpAmount, currency, key } = orderRes.data;

      const options = {
        key: key || process.env.NEXT_PUBLIC_RAZORPAY_KEY,
        amount: rzpAmount,
        currency,
        name: 'Buciiii TapWin',
        description: 'Wallet Deposit',
        order_id: orderId,
        handler: async (response: any) => {
          try {
            const verifyRes = await api.post('/payment/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            toast.success(`₹${amount} added to wallet! 🎉`);
            refreshUser();
            loadTransactions();
          } catch {
            toast.error('Payment verification failed. Contact support.');
          }
        },
        prefill: { contact: user?.phone ? `+91${user.phone}` : '', name: user?.name },
        theme: { color: '#00FFE0', backdrop_color: '#020409' },
        modal: { ondismiss: () => { setProcessing(false); } }
      };

      if (!window.Razorpay) {
        toast.error('Payment gateway loading. Try again.');
        setProcessing(false);
        return;
      }

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', () => {
        toast.error('Payment failed. Please try again.');
        setProcessing(false);
      });
      rzp.open();
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed to initiate payment');
    } finally {
      setProcessing(false);
    }
  };

  const handleWithdraw = async () => {
    const amount = parseFloat(withdrawAmount);
    if (!amount || amount < 100) return toast.error('Minimum withdrawal is ₹100');
    if (!upiId) return toast.error('Enter your UPI ID');
    if (amount > Number(user?.wallet_balance || 0)) return toast.error('Insufficient balance');

    setProcessing(true);
    try {
      await api.post('/wallet/withdraw', { amount, upi_id: upiId });
      toast.success('Withdrawal initiated! Credits within 24 hours.');
      setWithdrawAmount('');
      setUpiId('');
      refreshUser();
      loadTransactions();
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Withdrawal failed');
    } finally {
      setProcessing(false);
    }
  };

  const balance = Number(user?.wallet_balance || 0);

  return (
    <div className="min-h-screen bg-dark-900 bg-grid pb-8">
      {/* Header */}
      <div className="glass safe-top sticky top-0 z-40">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
          <Link href="/lobby" className="text-neon-cyan hover:opacity-80">←</Link>
          <h1 className="font-display text-xl font-bold text-white flex-1">WALLET</h1>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-6">
        {/* Balance card */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-3xl p-6 mb-6 text-center relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-br from-neon-cyan/5 to-neon-purple/5" />
          <p className="text-gray-500 text-sm font-mono mb-2 uppercase tracking-widest">Available Balance</p>
          <motion.div
            key={balance}
            initial={{ scale: 1.1 }}
            animate={{ scale: 1 }}
            className="font-display text-5xl font-bold text-neon-gold text-glow-gold mb-1"
          >
            ₹{balance.toFixed(2)}
          </motion.div>
          <p className="text-gray-600 text-xs font-mono">Secured in TapWin Vault</p>
        </motion.div>

        {/* Tabs */}
        <div className="flex glass rounded-2xl p-1 mb-5 gap-1">
          {(['deposit', 'withdraw', 'history'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`flex-1 py-2.5 rounded-xl font-display font-bold text-xs uppercase transition-all ${tab === t ? 'bg-neon-cyan text-dark-900' : 'text-gray-400 hover:text-white'}`}
            >
              {t === 'deposit' ? '⬇️ Add' : t === 'withdraw' ? '⬆️ Out' : '📋 History'}
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          {/* DEPOSIT TAB */}
          {tab === 'deposit' && (
            <motion.div key="deposit" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <p className="text-gray-400 text-sm mb-4 font-mono">Select amount to add:</p>

              {/* Quick amounts */}
              <div className="grid grid-cols-3 gap-3 mb-5">
                {DEPOSIT_AMOUNTS.map(amt => (
                  <button key={amt} onClick={() => { setDepositAmount(amt); setCustomAmount(''); }}
                    className={`py-3 rounded-xl font-display font-bold text-base border transition-all ${depositAmount === amt && !customAmount ? 'border-neon-cyan bg-neon-cyan/10 text-neon-cyan' : 'border-gray-700 text-gray-300 hover:border-neon-cyan/40'}`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>

              {/* Custom amount */}
              <div className="relative mb-5">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neon-gold font-bold text-xl">₹</span>
                <input
                  type="number"
                  value={customAmount}
                  onChange={e => { setCustomAmount(e.target.value); setDepositAmount(0); }}
                  placeholder="Custom amount"
                  className="w-full bg-dark-700 border border-gray-700 focus:border-neon-cyan rounded-2xl pl-10 pr-4 py-4 text-white font-body text-lg focus:outline-none transition-all placeholder-gray-600"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-gray-500 font-mono mb-4 px-1">
                <span>Min: ₹50</span>
                <span>2% platform fee applies to prize pool</span>
                <span>Max: ₹50,000</span>
              </div>

              <button
                onClick={handleDeposit}
                disabled={processing}
                className="btn-neon w-full py-4 bg-neon-cyan text-dark-900 font-display font-bold text-xl rounded-2xl glow-cyan disabled:opacity-50 transition-all hover:scale-[1.02] active:scale-[0.98]"
              >
                {processing ? '⏳ OPENING PAYMENT...' : `⚡ ADD ₹${customAmount || depositAmount} TO WALLET`}
              </button>

              <div className="mt-4 flex justify-center gap-4 text-xs text-gray-600 font-mono">
                <span>🔒 SSL Secured</span>
                <span>💳 Razorpay</span>
                <span>🏦 Bank Grade</span>
              </div>
            </motion.div>
          )}

          {/* WITHDRAW TAB */}
          {tab === 'withdraw' && (
            <motion.div key="withdraw" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <div className="glass rounded-2xl p-4 mb-5 border border-neon-gold/20">
                <p className="text-neon-gold text-sm font-mono">💡 Withdrawals are processed within 24 hours to your UPI ID.</p>
              </div>

              <div className="relative mb-4">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neon-gold font-bold text-xl">₹</span>
                <input
                  type="number"
                  value={withdrawAmount}
                  onChange={e => setWithdrawAmount(e.target.value)}
                  placeholder="Amount to withdraw"
                  className="w-full bg-dark-700 border border-gray-700 focus:border-neon-gold rounded-2xl pl-10 pr-4 py-4 text-white font-body text-lg focus:outline-none transition-all placeholder-gray-600"
                />
              </div>

              <input
                type="text"
                value={upiId}
                onChange={e => setUpiId(e.target.value)}
                placeholder="Your UPI ID (e.g. name@upi)"
                className="w-full bg-dark-700 border border-gray-700 focus:border-neon-gold rounded-2xl px-4 py-4 text-white font-body text-base focus:outline-none transition-all placeholder-gray-600 mb-4"
              />

              <div className="text-xs text-gray-500 font-mono px-1 mb-5">
                Available: ₹{balance.toFixed(2)} • Min: ₹100
              </div>

              <button
                onClick={handleWithdraw}
                disabled={processing || !withdrawAmount || !upiId || parseFloat(withdrawAmount) > balance}
                className="btn-neon w-full py-4 bg-neon-gold text-dark-900 font-display font-bold text-xl rounded-2xl disabled:opacity-50 transition-all hover:scale-[1.02]"
              >
                {processing ? '⏳ PROCESSING...' : '⬆️ WITHDRAW NOW'}
              </button>
            </motion.div>
          )}

          {/* HISTORY TAB */}
          {tab === 'history' && (
            <motion.div key="history" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              {loading ? (
                <div className="space-y-3">
                  {[1,2,3,4].map(i => <div key={i} className="glass rounded-2xl h-16 animate-pulse" />)}
                </div>
              ) : transactions.length === 0 ? (
                <div className="text-center py-16 text-gray-500">
                  <div className="text-4xl mb-3">📭</div>
                  <p>No transactions yet. Add money to get started!</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {transactions.map((tx, i) => (
                    <motion.div
                      key={tx.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.03 }}
                      className="glass rounded-xl p-4 flex items-center gap-3"
                    >
                      <span className="text-2xl">{txIcon(tx.type)}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-semibold truncate">{tx.note || tx.type}</p>
                        <p className="text-gray-600 text-xs font-mono">{new Date(tx.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                      </div>
                      <div className="text-right">
                        <p className={`font-display font-bold text-base ${txColor(tx.type)}`}>
                          {txSign(tx.type)}₹{Number(tx.amount).toFixed(2)}
                        </p>
                        <p className={`text-xs font-mono ${tx.status === 'SUCCESS' ? 'text-neon-green' : tx.status === 'PENDING' ? 'text-neon-gold' : 'text-neon-pink'}`}>
                          {tx.status}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
