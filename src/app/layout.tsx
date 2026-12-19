import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: "Paulie's Dynasty FF | League Analytics Dashboard",
  description:
    'Production dynasty fantasy football analytics powered by FantasyCalc, Sleeper, and Supabase.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060a13] font-sans text-slate-100 antialiased selection:bg-sky-500/30">
        {children}
      </body>
    </html>
  );
}
