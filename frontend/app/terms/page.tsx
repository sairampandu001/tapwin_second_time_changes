'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';

const sections = [
  {
    id: 'eligibility',
    title: '1. Eligibility',
    content: `Buciiii TapWin is open to Indian residents who are 18 years of age or older. By participating, you confirm that you are of legal age and that participation in skill-based games is not prohibited in your state. This platform is not available to residents of Assam, Odisha, Telangana, Andhra Pradesh, Nagaland, Sikkim, and Tamil Nadu where such games may be restricted.`
  },
  {
    id: 'skill-based',
    title: '2. Skill-Based Game',
    content: `TapWin is a game of skill. Rankings are determined solely by (1) number of correct answers and (2) time taken to answer. No element of chance, luck, or randomness determines the outcome. Questions are drawn from a verified question bank. Answers are objectively correct or incorrect.`
  },
  {
    id: 'payments',
    title: '3. Entry Fees & Payments',
    content: `The standard entry fee is ₹50 per game. Entry fees are non-refundable once a game has started. 98% of collected entry fees form the prize pool. TapWin retains 2% as a platform fee. Payments are processed securely via Razorpay. Minimum deposit: ₹50. Maximum deposit per transaction: ₹50,000.`
  },
  {
    id: 'prizes',
    title: '4. Prize Distribution',
    content: `Prizes are distributed based on final rankings after game completion. Top-ranked players receive prizes as follows: 2-5 players: 70% (1st), 30% (2nd). 6-20 players: 50% (1st), 30% (2nd), 20% (3rd). 21-100 players: Top 10% share equally. 100+ players: Top 20% share equally. Prizes are credited to your TapWin wallet immediately after game end.`
  },
  {
    id: 'withdrawals',
    title: '5. Withdrawals',
    content: `You may withdraw winnings to a verified UPI ID. Minimum withdrawal: ₹100. Withdrawals are processed within 24 hours on business days. TaxDeduction at Source (TDS) of 30% applies on net winnings above ₹10,000 as per Indian income tax laws. You are responsible for reporting winnings in your income tax return.`
  },
  {
    id: 'fair-play',
    title: '6. Fair Play & Anti-Cheat',
    content: `Each player may attempt each game only once. Switching browser tabs during a game is monitored and may result in disqualification. Using bots, scripts, or automated tools is strictly prohibited. Questions are shuffled uniquely per user to prevent answer sharing. Violation of fair play rules will result in immediate account suspension and forfeiture of all winnings.`
  },
  {
    id: 'responsible',
    title: '7. Responsible Gaming',
    content: `We encourage responsible gaming. Set limits on your deposits and play time. If you feel gaming is negatively affecting your life, please stop and seek help. Contact iCall at 9152987821 for gaming addiction support. TapWin is not liable for financial losses beyond deposited amounts.`
  },
  {
    id: 'privacy',
    title: '8. Privacy Policy',
    content: `We collect your phone number for account creation and OTP verification. We collect gameplay data for ranking and dispute resolution. We do not sell your personal data to third parties. Payment data is handled entirely by Razorpay and not stored on our servers. By using TapWin, you consent to collection and use of data as described herein.`
  },
  {
    id: 'account',
    title: '9. Account & Termination',
    content: `TapWin reserves the right to suspend or terminate accounts that violate these terms, engage in fraudulent activity, or abuse promotional offers. On termination, unused wallet balance will be refunded within 7 business days after verification. One account per person; multiple accounts may result in permanent ban.`
  },
  {
    id: 'liability',
    title: '10. Limitation of Liability',
    content: `TapWin is not liable for any indirect, incidental, or consequential damages arising from platform use. Our maximum liability is limited to the amount deposited in your wallet in the 30 days prior to any claim. We are not liable for internet connectivity issues, device failures, or acts of God that affect gameplay.`
  },
];

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-dark-900 bg-grid pb-16">
      <div className="glass sticky top-0 z-40 safe-top">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link href="/" className="text-neon-cyan hover:opacity-80">←</Link>
          <h1 className="font-display text-xl font-bold text-white">TERMS & CONDITIONS</h1>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-3xl p-6 mb-6 border border-neon-cyan/10"
        >
          <p className="text-neon-cyan font-display text-lg font-bold mb-2">Buciiii TapWin – User Agreement</p>
          <p className="text-gray-400 text-sm">
            Last updated: January 1, 2025. By accessing or using TapWin, you agree to be bound by these terms. Read carefully before playing.
          </p>
        </motion.div>

        {/* Quick navigation */}
        <div className="flex flex-wrap gap-2 mb-8">
          {sections.map(s => (
            <a key={s.id} href={`#${s.id}`}
              className="text-xs font-mono text-gray-500 hover:text-neon-cyan px-3 py-1 glass rounded-lg border border-gray-800 hover:border-neon-cyan/30 transition-all"
            >
              {s.title.split('. ')[1]}
            </a>
          ))}
        </div>

        {/* Sections */}
        <div className="space-y-5">
          {sections.map((section, i) => (
            <motion.div
              key={section.id}
              id={section.id}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
              className="glass rounded-2xl p-5"
            >
              <h2 className="font-display text-lg font-bold text-neon-cyan mb-3">{section.title}</h2>
              <p className="text-gray-300 text-sm leading-relaxed">{section.content}</p>
            </motion.div>
          ))}
        </div>

        <div className="mt-8 glass rounded-2xl p-5 border border-neon-pink/20">
          <p className="text-gray-400 text-sm text-center">
            For queries, contact: <a href="mailto:support@tapwin.in" className="text-neon-cyan hover:underline">support@tapwin.in</a>
          </p>
          <p className="text-gray-600 text-xs text-center mt-2 font-mono">
            © 2024 Buciiii TapWin. A skill-based game platform. Play responsibly.
          </p>
        </div>
      </div>
    </div>
  );
}
