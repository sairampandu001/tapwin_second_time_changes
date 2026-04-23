/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        neon: {
          cyan: '#00FFE0',
          pink: '#FF006E',
          gold: '#FFD700',
          purple: '#B400FF',
          green: '#00FF88',
        },
        dark: {
          900: '#020409',
          800: '#060C15',
          700: '#0A1628',
          600: '#0F2040',
          500: '#162A50',
        },
      },
      fontFamily: {
        display: ['Rajdhani', 'sans-serif'],
        body: ['Exo 2', 'sans-serif'],
        mono: ['Share Tech Mono', 'monospace'],
      },
      animation: {
        'pulse-neon': 'pulse-neon 2s ease-in-out infinite',
        'glow-cyan': 'glow-cyan 2s ease-in-out infinite alternate',
        'float': 'float 3s ease-in-out infinite',
        'scan': 'scan 3s linear infinite',
        'count-down': 'count-down 1s linear',
      },
      keyframes: {
        'pulse-neon': {
          '0%, 100%': { boxShadow: '0 0 5px #00FFE0, 0 0 20px #00FFE0' },
          '50%': { boxShadow: '0 0 20px #00FFE0, 0 0 60px #00FFE0, 0 0 100px #00FFE0' },
        },
        'glow-cyan': {
          'from': { textShadow: '0 0 10px #00FFE0, 0 0 20px #00FFE0' },
          'to': { textShadow: '0 0 20px #00FFE0, 0 0 40px #00FFE0, 0 0 80px #00FFE0' },
        },
        'float': {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        'scan': {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100vh)' },
        },
      },
      backgroundImage: {
        'grid-pattern': "linear-gradient(rgba(0,255,224,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,224,0.05) 1px, transparent 1px)",
        'neon-gradient': 'linear-gradient(135deg, #00FFE0 0%, #B400FF 50%, #FF006E 100%)',
        'dark-gradient': 'linear-gradient(180deg, #020409 0%, #060C15 100%)',
      },
      backgroundSize: {
        'grid': '50px 50px',
      },
    },
  },
  plugins: [],
};
