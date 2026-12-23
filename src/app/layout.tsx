import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: "Paulie's on 4th & 14 | Dynasty Poker Club",
  description:
    'Backroom dynasty fantasy football analytics powered by FantasyCalc, Sleeper, and Supabase.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#07140f] font-sans text-[#f3ece0] antialiased selection:bg-amber-500/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
