import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

const bannerScript = localFont({
  src: './fonts/LobsterTwo-BoldItalic.woff2',
  weight: '700',
  style: 'italic',
  variable: '--font-banner-script',
  display: 'swap',
});

export const metadata: Metadata = {
  title: "Paulie's on 4th & 14 | Dynasty Poker Club",
  description: 'Playing poker, eating Italian, and watching football',
  icons: {
    icon: '/paulies-logo.png',
    shortcut: '/paulies-logo.png',
    apple: '/paulies-logo.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={bannerScript.variable}>
      <body className="min-h-screen bg-[#f8f3e9] font-sans text-[#1c1915] antialiased selection:bg-amber-200/70 selection:text-[#1c1915]">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
