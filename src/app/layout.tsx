import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

export const metadata: Metadata = {
  title: "Paulie's on 4th & 14 | Dynasty Poker Club",
  description: 'Playing poker, eating Italian, and watching football',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f8f3e9] font-sans text-[#1c1915] antialiased selection:bg-amber-200/70 selection:text-[#1c1915]">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
