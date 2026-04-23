'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import Link from 'next/link';
import * as THREE from 'three';
import api from '@/lib/api';

// ── Live stats ticker ────────────────────────────────────────────────
function LiveStats() {
  const [stats, setStats] = useState({ total_users: 0, live_games: 0, total_winnings_paid: 0 });

  useEffect(() => {
    api.get('/games/live-stats').then(r => setStats(r.data)).catch(() => {});
    const id = setInterval(() => {
      api.get('/games/live-stats').then(r => setStats(r.data)).catch(() => {});
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const items = [
    { label: 'Players', value: Number(stats.total_users).toLocaleString('en-IN'), icon: '👾' },
    { label: 'Live Games', value: Number(stats.live_games).toLocaleString('en-IN'), icon: '🔴' },
    { label: 'Winnings Paid', value: `₹${(Number(stats.total_winnings_paid) / 100000).toFixed(1)}L`, icon: '💰' },
  ];

  return (
    <div className="flex flex-wrap justify-center gap-4 md:gap-8">
      {items.map((item, i) => (
        <motion.div
          key={item.label}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8 + i * 0.15 }}
          className="glass rounded-2xl px-6 py-3 text-center min-w-[110px]"
        >
          <div className="text-2xl mb-1">{item.icon}</div>
          <div className="font-display text-xl font-bold text-neon-cyan text-glow-cyan">{item.value}</div>
          <div className="text-xs text-gray-400 font-mono uppercase tracking-widest">{item.label}</div>
        </motion.div>
      ))}
    </div>
  );
}

// ── Three.js floating particles canvas ──────────────────────────────
function HeroCanvas() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mountRef.current) return;
    const W = mountRef.current.clientWidth;
    const H = mountRef.current.clientHeight;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mountRef.current.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 1000);
    camera.position.z = 5;

    // Particle system
    const N = 600;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(N * 3);
    const colors = new Float32Array(N * 3);
    const sizes = new Float32Array(N);
    const velocities = new Float32Array(N * 3);

    const palette = [
      new THREE.Color('#00FFE0'),
      new THREE.Color('#B400FF'),
      new THREE.Color('#FF006E'),
      new THREE.Color('#FFD700'),
    ];

    for (let i = 0; i < N; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10;

      velocities[i * 3] = (Math.random() - 0.5) * 0.005;
      velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.005;
      velocities[i * 3 + 2] = 0;

      const col = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;

      sizes[i] = Math.random() * 4 + 1;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.PointsMaterial({
      size: 0.08,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      sizeAttenuation: true,
    });

    const particles = new THREE.Points(geo, mat);
    scene.add(particles);

    // Grid lines
    const gridHelper = new THREE.GridHelper(40, 40, 0x00FFE0, 0x0A2040);
    gridHelper.position.y = -4;
    gridHelper.material.opacity = 0.15;
    (gridHelper.material as THREE.Material).transparent = true;
    scene.add(gridHelper);

    // Mouse interaction
    let mouseX = 0, mouseY = 0;
    const onMouseMove = (e: MouseEvent) => {
      mouseX = (e.clientX / W - 0.5) * 2;
      mouseY = -(e.clientY / H - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMouseMove);

    let frame = 0;
    const animate = () => {
      const rafId = requestAnimationFrame(animate);
      frame++;

      // Animate particles
      const pos = geo.attributes.position.array as Float32Array;
      for (let i = 0; i < N; i++) {
        pos[i * 3] += velocities[i * 3];
        pos[i * 3 + 1] += velocities[i * 3 + 1];

        if (Math.abs(pos[i * 3]) > 10) velocities[i * 3] *= -1;
        if (Math.abs(pos[i * 3 + 1]) > 10) velocities[i * 3 + 1] *= -1;
      }
      geo.attributes.position.needsUpdate = true;

      particles.rotation.y += 0.001;
      particles.rotation.x += 0.0005;

      camera.position.x += (mouseX * 0.5 - camera.position.x) * 0.02;
      camera.position.y += (mouseY * 0.5 - camera.position.y) * 0.02;
      camera.lookAt(scene.position);

      gridHelper.rotation.y += 0.002;

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
      if (mountRef.current && renderer.domElement.parentNode === mountRef.current) {
        mountRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0 z-0" />;
}

// ── How it works steps ───────────────────────────────────────────────
const steps = [
  { icon: '💳', title: 'Add Money', desc: 'Deposit ₹50+ to your secure wallet via UPI / card / netbanking.' },
  { icon: '🎮', title: 'Join a Battle', desc: 'Pick an active quiz battle. Entry fee: ₹50. Prize pool grows with players.' },
  { icon: '⚡', title: 'Answer Fast', desc: '10 questions. 60 seconds. Fastest correct answers rank highest.' },
  { icon: '🏆', title: 'Win Instantly', desc: 'Top rankers win real money. Credited to wallet in seconds.' },
];

// ── Game features ────────────────────────────────────────────────────
const features = [
  { icon: '🧠', title: 'Pure Skill', desc: 'No luck. Higher score + faster time = higher rank.' },
  { icon: '🔒', title: 'Secure', desc: 'Bank-grade encryption. Razorpay payments. KYC verified.' },
  { icon: '⚡', title: 'Instant', desc: 'Winnings credited instantly to your TapWin wallet.' },
  { icon: '🛡️', title: 'Fair Play', desc: 'Anti-cheat: tab detection, shuffle, one attempt per game.' },
  { icon: '📱', title: 'Mobile First', desc: 'Installable PWA. Works perfectly on any device.' },
  { icon: '🎯', title: 'Any Topic', desc: 'GK, sports, Bollywood, science, current affairs & more.' },
];

// ── Main page ────────────────────────────────────────────────────────
export default function LandingPage() {
  const { scrollY } = useScroll();
  const heroOpacity = useTransform(scrollY, [0, 400], [1, 0]);
  const heroY = useTransform(scrollY, [0, 400], [0, -60]);

  return (
    <div className="min-h-screen bg-dark-900 bg-grid overflow-x-hidden">

      {/* Navbar */}
      <nav className="fixed top-0 left-0 right-0 z-50 glass safe-top">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="font-display text-2xl font-bold">
            <span className="text-white">BUCIIII</span>
            <span className="text-neon-cyan text-glow-cyan"> TAPWIN</span>
          </div>
          <div className="flex gap-3">
            <Link href="/login" className="btn-neon px-4 py-2 text-sm font-semibold text-neon-cyan border border-neon-cyan/30 rounded-xl hover:bg-neon-cyan/10 transition-all">
              Login
            </Link>
            <Link href="/login" className="btn-neon px-4 py-2 text-sm font-bold bg-neon-cyan text-dark-900 rounded-xl hover:shadow-lg hover:shadow-neon-cyan/30 transition-all">
              Play Now
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative min-h-screen flex flex-col items-center justify-center overflow-hidden pt-20">
        <HeroCanvas />

        {/* Gradient overlays */}
        <div className="absolute inset-0 bg-gradient-to-b from-dark-900/30 via-transparent to-dark-900 z-10 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-radial from-neon-cyan/5 via-transparent to-transparent z-10 pointer-events-none" />

        <motion.div
          style={{ opacity: heroOpacity, y: heroY }}
          className="relative z-20 text-center px-4 max-w-4xl mx-auto"
        >
          {/* Live badge */}
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2 }}
            className="inline-flex items-center gap-2 glass rounded-full px-4 py-2 mb-6"
          >
            <span className="w-2 h-2 bg-neon-pink rounded-full live-indicator" />
            <span className="text-xs font-mono text-neon-pink uppercase tracking-widest">Live Games Active</span>
          </motion.div>

          {/* Main headline */}
          <motion.h1
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.7 }}
            className="font-display text-5xl md:text-7xl lg:text-8xl font-bold leading-tight mb-4"
          >
            <span className="block text-white">QUIZ.</span>
            <span className="block text-neon-cyan text-glow-cyan">RANK.</span>
            <span className="block bg-gradient-to-r from-neon-gold via-neon-pink to-neon-purple bg-clip-text text-transparent">
              WIN REAL CASH.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6 }}
            className="text-gray-300 text-lg md:text-xl max-w-2xl mx-auto mb-8 font-body"
          >
            India's #1 skill-based quiz battle platform. Answer faster, rank higher, win bigger.
            <span className="text-neon-gold font-semibold"> ₹50 entry. Real winnings.</span>
          </motion.p>

          {/* CTA Buttons */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7 }}
            className="flex flex-col sm:flex-row gap-4 justify-center mb-12"
          >
            <Link href="/login" className="btn-neon group relative px-8 py-4 bg-neon-cyan text-dark-900 font-display font-bold text-xl rounded-2xl glow-cyan transition-all hover:scale-105">
              <span className="relative z-10">⚡ PLAY NOW – ₹50</span>
            </Link>
            <Link href="#how-it-works" className="btn-neon px-8 py-4 border border-neon-cyan/40 text-neon-cyan font-display font-bold text-xl rounded-2xl hover:bg-neon-cyan/10 transition-all">
              How It Works →
            </Link>
          </motion.div>

          {/* Live Stats */}
          <LiveStats />
        </motion.div>

        {/* Scroll indicator */}
        <motion.div
          animate={{ y: [0, 10, 0] }}
          transition={{ repeat: Infinity, duration: 2 }}
          className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 text-neon-cyan/50"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M12 5v14M5 12l7 7 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          </svg>
        </motion.div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-24 px-4 relative z-10">
        <div className="max-w-6xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <h2 className="font-display text-4xl md:text-5xl font-bold mb-4">
              <span className="text-white">HOW TO </span>
              <span className="text-neon-cyan text-glow-cyan">WIN</span>
            </h2>
            <p className="text-gray-400 text-lg">Four simple steps to start winning real money</p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {steps.map((step, i) => (
              <motion.div
                key={step.title}
                initial={{ opacity: 0, y: 40 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className="glass rounded-2xl p-6 text-center relative group hover:border-neon-cyan/40 transition-all duration-300"
              >
                <div className="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-neon-cyan text-dark-900 font-display font-bold text-sm flex items-center justify-center">
                  {i + 1}
                </div>
                <div className="text-5xl mb-4">{step.icon}</div>
                <h3 className="font-display text-xl font-bold text-white mb-2">{step.title}</h3>
                <p className="text-gray-400 text-sm leading-relaxed">{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Prize Banner */}
      <section className="py-16 px-4 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-neon-cyan/10 via-neon-purple/10 to-neon-pink/10" />
        <div className="max-w-4xl mx-auto text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            className="glass rounded-3xl p-8 md:p-12 border border-neon-gold/20"
          >
            <div className="text-6xl mb-4">🏆</div>
            <h2 className="font-display text-4xl md:text-6xl font-bold text-neon-gold text-glow-gold mb-4">
              WIN UP TO ₹10,000+
            </h2>
            <p className="text-gray-300 text-lg mb-6">Per game. Per quiz. No luck needed – just knowledge and speed.</p>
            <div className="flex flex-wrap justify-center gap-4 text-sm font-mono">
              <span className="px-4 py-2 rounded-lg bg-neon-gold/10 border border-neon-gold/30 text-neon-gold">Entry: ₹50</span>
              <span className="px-4 py-2 rounded-lg bg-neon-cyan/10 border border-neon-cyan/30 text-neon-cyan">10 Questions</span>
              <span className="px-4 py-2 rounded-lg bg-neon-pink/10 border border-neon-pink/30 text-neon-pink">60 Seconds</span>
              <span className="px-4 py-2 rounded-lg bg-neon-green/10 border border-neon-green/30 text-neon-green">Instant Payout</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-24 px-4">
        <div className="max-w-6xl mx-auto">
          <motion.h2
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="font-display text-4xl md:text-5xl font-bold text-center mb-16"
          >
            <span className="text-white">WHY </span>
            <span className="text-neon-pink text-glow-pink">TAPWIN</span>
            <span className="text-white"> WINS</span>
          </motion.h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08 }}
                whileHover={{ scale: 1.02, borderColor: 'rgba(0,255,224,0.4)' }}
                className="glass rounded-2xl p-6 group cursor-default transition-all duration-300"
              >
                <div className="text-4xl mb-3">{f.icon}</div>
                <h3 className="font-display text-lg font-bold text-neon-cyan mb-2">{f.title}</h3>
                <p className="text-gray-400 text-sm leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-24 px-4 text-center">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="max-w-2xl mx-auto"
        >
          <h2 className="font-display text-5xl md:text-6xl font-bold mb-6">
            <span className="text-white">READY TO </span>
            <span className="text-neon-cyan text-glow-cyan">WIN?</span>
          </h2>
          <p className="text-gray-400 text-lg mb-8">Join 50,000+ players competing every day.</p>
          <Link href="/login" className="btn-neon inline-flex items-center gap-3 px-10 py-5 bg-gradient-to-r from-neon-cyan to-neon-purple text-white font-display font-bold text-2xl rounded-2xl hover:scale-105 transition-all shadow-2xl shadow-neon-cyan/20">
            🚀 START WINNING NOW
          </Link>
          <p className="text-gray-500 text-xs mt-4 font-mono">18+ only • Play responsibly • Skill-based game</p>
        </motion.div>
      </section>

      {/* Footer */}
      <footer className="glass border-t border-neon-cyan/10 py-8 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="font-display text-xl font-bold">
              <span className="text-white">BUCIIII</span>
              <span className="text-neon-cyan"> TAPWIN</span>
            </div>
            <div className="flex gap-6 text-sm text-gray-400">
              <Link href="/terms" className="hover:text-neon-cyan transition-colors">Terms & Conditions</Link>
              <Link href="/terms#privacy" className="hover:text-neon-cyan transition-colors">Privacy Policy</Link>
              <Link href="/terms#responsible" className="hover:text-neon-cyan transition-colors">Responsible Gaming</Link>
            </div>
            <p className="text-gray-600 text-xs font-mono">© 2024 Buciiii TapWin. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
