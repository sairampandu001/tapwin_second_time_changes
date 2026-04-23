'use client';

// Lightweight canvas-based confetti — no external deps
export const fireWinConfetti = () => {
  if (typeof window === 'undefined') return;

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:9999;';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d')!;
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ['#00FFE0', '#FFD700', '#FF006E', '#B400FF', '#00FF88', '#FFFFFF'];
  const particles: Particle[] = [];
  const count = 120;

  interface Particle {
    x: number; y: number;
    vx: number; vy: number;
    color: string;
    size: number;
    rotation: number;
    rotationSpeed: number;
    gravity: number;
    opacity: number;
    shape: 'rect' | 'circle';
  }

  for (let i = 0; i < count; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: -10,
      vx: (Math.random() - 0.5) * 8,
      vy: Math.random() * 4 + 2,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: Math.random() * 10 + 5,
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 10,
      gravity: 0.15,
      opacity: 1,
      shape: Math.random() > 0.5 ? 'rect' : 'circle',
    });
  }

  let frame = 0;
  const animate = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    particles.forEach((p) => {
      p.vy       += p.gravity;
      p.x        += p.vx;
      p.y        += p.vy;
      p.rotation += p.rotationSpeed;
      p.opacity  -= 0.008;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0, p.opacity);
      ctx.fillStyle = p.color;

      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    frame++;
    if (frame < 200 && particles.some(p => p.opacity > 0)) {
      requestAnimationFrame(animate);
    } else {
      canvas.remove();
    }
  };

  requestAnimationFrame(animate);
};

export const fireSmallConfetti = () => {
  if (typeof window === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:9999;';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ['#00FFE0', '#FFD700'];
  const particles = Array.from({ length: 40 }, () => ({
    x: Math.random() * canvas.width,
    y: canvas.height / 2,
    vx: (Math.random() - 0.5) * 6,
    vy: -Math.random() * 8 - 2,
    color: colors[Math.floor(Math.random() * colors.length)],
    size: Math.random() * 6 + 3,
    opacity: 1,
    gravity: 0.2,
  }));

  let f = 0;
  const animate = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.vy += p.gravity; p.x += p.vx; p.y += p.vy; p.opacity -= 0.015;
      ctx.globalAlpha = Math.max(0, p.opacity);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
    f++;
    if (f < 100) requestAnimationFrame(animate);
    else canvas.remove();
  };
  requestAnimationFrame(animate);
};
