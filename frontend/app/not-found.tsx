import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-dark-900 bg-grid flex flex-col items-center justify-center px-4 text-center">
      <div className="text-8xl mb-6 font-display font-bold text-neon-cyan text-glow-cyan">404</div>
      <h1 className="font-display text-3xl font-bold text-white mb-2">PAGE NOT FOUND</h1>
      <p className="text-gray-500 mb-8">This arena doesn't exist. Head back to the lobby.</p>
      <Link href="/lobby" className="btn-neon px-8 py-4 bg-neon-cyan text-dark-900 font-display font-bold text-xl rounded-2xl glow-cyan hover:scale-105 transition-all">
        ← BACK TO LOBBY
      </Link>
    </div>
  );
}
