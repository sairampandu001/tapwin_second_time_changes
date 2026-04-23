import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Toaster } from 'react-hot-toast';

export const metadata: Metadata = {
  title: 'Buciiii TapWin – Win Real Money with Your Brain',
  description: 'India\'s most exciting skill-based quiz platform. Answer fast, rank high, win real money instantly.',
  keywords: 'quiz game, real money, skill game, tapwin, buciiii, win money online',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'TapWin',
  },
  openGraph: {
    title: 'Buciiii TapWin – Win Real Money',
    description: 'Skill-based quiz battles. ₹50 entry. Real winnings.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#020409',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="apple-touch-icon" href="/icons/icon-192x192.png" />
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className="bg-dark-900 text-white font-body antialiased scanline">
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            duration: 3000,
            style: {
              background: '#0A1628',
              color: '#fff',
              border: '1px solid rgba(0,255,224,0.3)',
              borderRadius: '12px',
              fontFamily: "'Exo 2', sans-serif",
              fontSize: '14px',
            },
            success: {
              iconTheme: { primary: '#00FF88', secondary: '#0A1628' },
            },
            error: {
              iconTheme: { primary: '#FF006E', secondary: '#0A1628' },
            },
          }}
        />
      </body>
    </html>
  );
}
