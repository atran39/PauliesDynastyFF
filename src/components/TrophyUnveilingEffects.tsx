'use client';

import { useEffect, useRef, useState } from 'react';
import { Sparkles, Theater } from 'lucide-react';

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  secondaryColor: string;
  kind: 'chrysanthemum' | 'willow' | 'double';
  trail: Array<{ x: number; y: number }>;
  exploded: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  decay: number;
  size: number;
  gravity: number;
  drag: number;
  twinkle: boolean;
  trail: Array<{ x: number; y: number }>;
}

const CELEBRATION_PALETTES: Array<[string, string]> = [
  ['#fde68a', '#f59e0b'], // Casa Paulie Gold
  ['#fff7d6', '#fbbf24'], // Champagne Sparkle
  ['#fb7185', '#fde68a'], // Crimson Velvet + Gold
  ['#34d399', '#fef08a'], // Poker Felt Emerald + Gold
  ['#f97316', '#fef3c7'], // Warm Amber Fire
  ['#e2e8f0', '#93c5fd'], // Platinum + Championship Blue
];

const SHAME_PALETTES: Array<[string, string]> = [
  ['#fb7185', '#fda4af'], // Rose Velvet
  ['#fde68a', '#f97316'], // Amber Spark
  ['#e879f9', '#fbcfe8'], // Cheeky Magenta
  ['#f43f5e', '#fef08a'], // Crimson Burst
];

/**
 * Full-screen sweeping stage spotlights + high-DPI HTML5 Canvas fireworks show.
 * Triggered whenever the trophy bookcase curtains are opened/dropped (`showId` increments).
 */
export function CelebrationShowOverlay({
  showId,
  tone = 'gold',
}: {
  showId: number;
  tone?: 'gold' | 'shame';
}) {
  const [activeId, setActiveId] = useState<number>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (showId <= 0) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const rafStart = window.requestAnimationFrame(() => {
      setActiveId(showId);
    });

    if (reducedMotion) {
      const quickTimer = window.setTimeout(() => setActiveId(0), 1200);
      return () => {
        window.cancelAnimationFrame(rafStart);
        window.clearTimeout(quickTimer);
      };
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) {
      const fallbackTimer = window.setTimeout(() => setActiveId(0), 4800);
      return () => {
        window.cancelAnimationFrame(rafStart);
        window.clearTimeout(fallbackTimer);
      };
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const palettes = tone === 'shame' ? SHAME_PALETTES : CELEBRATION_PALETTES;
    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];

    const spawnBurst = (
      x: number,
      y: number,
      primary: string,
      secondary: string,
      kind: Rocket['kind']
    ) => {
      const count = kind === 'willow' ? 54 : kind === 'double' ? 68 : 48;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const speedBase =
          kind === 'willow'
            ? 2.2 + Math.random() * 3.8
            : kind === 'double' && i % 2 === 0
              ? 1.8 + Math.random() * 2.1
              : 3.1 + Math.random() * 4.5;
        const isInner = kind === 'double' && i % 2 === 0;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speedBase,
          vy: Math.sin(angle) * speedBase - 0.5,
          color: isInner || Math.random() < 0.35 ? secondary : primary,
          alpha: 1,
          decay:
            kind === 'willow'
              ? 0.0085 + Math.random() * 0.006
              : 0.013 + Math.random() * 0.01,
          size: kind === 'willow' ? 2.2 + Math.random() * 1.4 : 2 + Math.random() * 1.8,
          gravity: kind === 'willow' ? 0.085 : 0.055,
          drag: kind === 'willow' ? 0.968 : 0.962,
          twinkle: Math.random() < 0.55,
          trail: [],
        });
      }

      // Drifting champagne shimmer embers
      for (let g = 0; g < 16; g++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 0.6 + Math.random() * 2.2;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 0.3,
          color: '#fffbeb',
          alpha: 0.95,
          decay: 0.018 + Math.random() * 0.012,
          size: 1.4 + Math.random() * 1.1,
          gravity: 0.03,
          drag: 0.975,
          twinkle: true,
          trail: [],
        });
      }
    };

    const launchRocket = (xRatio: number, yRatio: number, kind: Rocket['kind']) => {
      const [primary, secondary] = palettes[Math.floor(Math.random() * palettes.length)];
      const startX = width * xRatio + (Math.random() - 0.5) * 60;
      const targetY = height * yRatio;
      const travel = Math.max(120, height * 1.02 - targetY);
      const vy = -Math.sqrt(2 * 0.24 * travel) - 1.2;
      rockets.push({
        x: Math.max(40, Math.min(width - 40, startX)),
        y: height + 12,
        vx: (Math.random() - 0.5) * 2.2,
        vy,
        targetY,
        color: primary,
        secondaryColor: secondary,
        kind,
        trail: [],
        exploded: false,
      });
    };

    // Choreographed 13-shell theatrical salvo across the entire viewport
    const schedule: Array<{ delay: number; x: number; y: number; kind: Rocket['kind'] }> = [
      { delay: 40, x: 0.5, y: 0.22, kind: 'double' },
      { delay: 140, x: 0.22, y: 0.28, kind: 'chrysanthemum' },
      { delay: 180, x: 0.78, y: 0.26, kind: 'chrysanthemum' },
      { delay: 460, x: 0.36, y: 0.2, kind: 'willow' },
      { delay: 560, x: 0.64, y: 0.21, kind: 'willow' },
      { delay: 920, x: 0.16, y: 0.32, kind: 'double' },
      { delay: 1020, x: 0.84, y: 0.3, kind: 'double' },
      { delay: 1320, x: 0.5, y: 0.18, kind: 'willow' },
      { delay: 1650, x: 0.28, y: 0.24, kind: 'chrysanthemum' },
      { delay: 1780, x: 0.72, y: 0.24, kind: 'chrysanthemum' },
      { delay: 2200, x: 0.42, y: 0.2, kind: 'double' },
      { delay: 2320, x: 0.58, y: 0.2, kind: 'willow' },
      { delay: 2480, x: 0.5, y: 0.26, kind: 'double' },
    ];

    const timers: number[] = schedule.map((s) =>
      window.setTimeout(() => launchRocket(s.x, s.y, s.kind), s.delay)
    );

    let rafId = 0;
    const startedAt = performance.now();
    const maxDurationMs = 5600;

    const tick = (now: number) => {
      const elapsed = now - startedAt;

      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 7) r.trail.shift();

        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.24;

        for (let t = 0; t < r.trail.length; t++) {
          const pt = r.trail[t];
          const ratio = (t + 1) / r.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 1.8 * ratio, 0, Math.PI * 2);
          ctx.fillStyle = r.color;
          ctx.globalAlpha = ratio * 0.85;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -0.8) {
          spawnBurst(r.x, r.y, r.color, r.secondaryColor, r.kind);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 5) p.trail.shift();

        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;

        if (p.alpha <= 0.02) {
          sparks.splice(i, 1);
          continue;
        }

        const flicker = p.twinkle ? 0.6 + Math.random() * 0.4 : 1;
        const drawAlpha = Math.max(0, Math.min(1, p.alpha * flicker));

        if (p.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(p.trail[0].x, p.trail[0].y);
          for (let t = 1; t < p.trail.length; t++) {
            ctx.lineTo(p.trail[t].x, p.trail[t].y);
          }
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * 0.75;
          ctx.globalAlpha = drawAlpha * 0.55;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = drawAlpha;
        ctx.fill();
      }

      ctx.globalAlpha = 1;

      if (elapsed < maxDurationMs || rockets.length > 0 || sparks.length > 0) {
        if (elapsed < maxDurationMs + 1400) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          ctx.clearRect(0, 0, width, height);
          setActiveId(0);
        }
      } else {
        ctx.clearRect(0, 0, width, height);
        setActiveId(0);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafStart);
      window.cancelAnimationFrame(rafId);
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [showId, tone]);

  const isRunning = activeId > 0 && activeId === showId;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[100] overflow-hidden ${
        isRunning ? 'block' : 'hidden'
      }`}
    >
      {/* Initial Golden Stage Flash Bloom */}
      <div
        key={`flash-${showId}`}
        className="unveil-flash-burst absolute inset-0"
        style={{
          background:
            tone === 'shame'
              ? 'radial-gradient(circle at 50% 35%, rgba(251, 113, 133, 0.55), transparent 70%)'
              : 'radial-gradient(circle at 50% 35%, rgba(254, 240, 138, 0.65), rgba(245, 158, 11, 0.18) 45%, transparent 72%)',
        }}
      />

      {/* Sweeping Stage Spotlight Beams */}
      <div
        key={`beam-l-${showId}`}
        className="unveil-beam-left absolute -top-24 -left-16 h-[135vh] w-[42vw] max-w-[520px] mix-blend-screen"
        style={{
          background:
            tone === 'shame'
              ? 'linear-gradient(180deg, rgba(253, 164, 175, 0.68) 0%, rgba(244, 63, 94, 0.22) 48%, transparent 88%)'
              : 'linear-gradient(180deg, rgba(254, 249, 195, 0.72) 0%, rgba(245, 158, 11, 0.22) 48%, transparent 88%)',
          clipPath: 'polygon(42% 0%, 58% 0%, 100% 100%, 0% 100%)',
          filter: 'blur(10px)',
        }}
      />

      <div
        key={`beam-r-${showId}`}
        className="unveil-beam-right absolute -top-24 -right-16 h-[135vh] w-[42vw] max-w-[520px] mix-blend-screen"
        style={{
          background:
            tone === 'shame'
              ? 'linear-gradient(180deg, rgba(254, 240, 138, 0.62) 0%, rgba(225, 29, 72, 0.22) 48%, transparent 88%)'
              : 'linear-gradient(180deg, rgba(254, 240, 138, 0.72) 0%, rgba(217, 119, 6, 0.22) 48%, transparent 88%)',
          clipPath: 'polygon(42% 0%, 58% 0%, 100% 100%, 0% 100%)',
          filter: 'blur(10px)',
        }}
      />

      <div
        key={`beam-c-${showId}`}
        className="unveil-beam-center absolute -top-12 left-1/2 h-[85vh] w-[72vw] -translate-x-1/2 mix-blend-screen"
        style={{
          background:
            tone === 'shame'
              ? 'radial-gradient(ellipse 65% 75% at 50% 0%, rgba(251, 113, 133, 0.42), transparent 72%)'
              : 'radial-gradient(ellipse 65% 75% at 50% 0%, rgba(254, 243, 199, 0.48), rgba(245, 158, 11, 0.14) 45%, transparent 74%)',
        }}
      />

      {/* High-DPI Full-Screen Fireworks Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}

/**
 * Single theatrical crimson velvet curtain draped across the entire trophy bookcase,
 * complete with gleaming brass rod, scalloped top valance, gold bullion fringe,
 * and a clickable unveiling medallion. Smoothly parts outward when opened and draws
 * back together when closed.
 */
export function VelvetCurtainOverlay({
  isOpen,
  onUnveil,
  kicker,
  headline,
  subtext,
}: {
  isOpen: boolean;
  onUnveil: () => void;
  kicker: string;
  headline: string;
  subtext?: string;
}) {
  // Release the tall side curtain transform layers once the open transition completes
  // so mobile browsers never hold giant GPU-composited layers during vertical scrolling,
  // while still animating smoothly both when opening AND when closing.
  const [panelsMounted, setPanelsMounted] = useState(!isOpen);
  const [panelsParted, setPanelsParted] = useState(isOpen);

  useEffect(() => {
    if (isOpen) {
      const raf = window.requestAnimationFrame(() => setPanelsParted(true));
      const timer = window.setTimeout(() => setPanelsMounted(false), 1150);
      return () => {
        window.cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      setPanelsMounted(true);
      raf2 = window.requestAnimationFrame(() => {
        setPanelsParted(false);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [isOpen]);

  return (
    <div
      className={`absolute inset-0 z-20 overflow-hidden ${
        isOpen ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Gleaming Brass Curtain Rod */}
      <div
        aria-hidden="true"
        className="velvet-curtain-rod absolute inset-x-0 top-0 z-30 h-2.5"
      />

      {/* Overhead Scalloped Crimson Velvet Valance */}
      <div
        aria-hidden="true"
        className="velvet-curtain-valance absolute inset-x-0 top-2 z-20 h-6 sm:h-7"
      />

      {/* Left & Right Velvet Curtain Panels (removed from compositor once fully parted) */}
      {panelsMounted ? (
        <>
          <div
            aria-hidden="true"
            className="velvet-curtain-panel absolute top-2 bottom-0 left-0 z-10 w-1/2 origin-left border-r-2 border-[#f3d485]/80 transition-[transform,opacity] duration-[1050ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              transform: panelsParted ? 'translateX(-102%) scaleX(0.42)' : 'translateX(0%) scaleX(1)',
              opacity: panelsParted ? 0 : 1,
            }}
          >
            <div className="absolute inset-y-0 right-1.5 w-[2px] bg-gradient-to-b from-[#fef08a]/80 via-[#d4a23e]/60 to-[#fef08a]/80" />
            <div className="velvet-curtain-fringe absolute inset-x-0 bottom-0 h-2.5" />
          </div>

          <div
            aria-hidden="true"
            className="velvet-curtain-panel absolute top-2 right-0 bottom-0 z-10 w-1/2 origin-right border-l-2 border-[#f3d485]/80 transition-[transform,opacity] duration-[1050ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              transform: panelsParted ? 'translateX(102%) scaleX(0.42)' : 'translateX(0%) scaleX(1)',
              opacity: panelsParted ? 0 : 1,
            }}
          >
            <div className="absolute inset-y-0 left-1.5 w-[2px] bg-gradient-to-b from-[#fef08a]/80 via-[#d4a23e]/60 to-[#fef08a]/80" />
            <div className="velvet-curtain-fringe absolute inset-x-0 bottom-0 h-2.5" />
          </div>
        </>
      ) : null}

      {/* Clickable Full-Curtain Unveiling Trigger */}
      <button
        type="button"
        onClick={onUnveil}
        tabIndex={isOpen ? -1 : 0}
        aria-label={`Open curtains to unveil ${headline}`}
        className={`group absolute inset-0 z-20 flex items-center justify-center px-4 py-10 text-center transition-all duration-400 focus:outline-none ${
          isOpen
            ? 'pointer-events-none scale-95 opacity-0'
            : 'cursor-pointer scale-100 opacity-100'
        }`}
      >
        {/* Vertical Braided Gold Pull Cord */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-4 left-1/2 h-40 w-[3px] -translate-x-1/2 bg-gradient-to-b from-[#fef08a] via-[#d4a23e] to-transparent opacity-75"
        />

        <div className="relative flex max-w-sm flex-col items-center rounded-2xl border-2 border-[#f3d485]/85 bg-gradient-to-b from-[#2b0910]/95 via-[#1c060a]/95 to-[#120306]/95 px-6 py-5 shadow-[0_18px_45px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,244,200,0.45)] backdrop-blur-[2px] transition duration-300 group-hover:scale-[1.04] group-hover:border-[#fef08a] group-focus-visible:ring-2 group-focus-visible:ring-[#fef08a]">
          <span aria-hidden="true" className="absolute top-1.5 left-2.5 font-serif text-[10px] text-[#f3d485]/70">♠</span>
          <span aria-hidden="true" className="absolute top-1.5 right-2.5 font-serif text-[10px] text-[#f3d485]/70">♦</span>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f3d485]/50 bg-[#f3d485]/15 px-3 py-0.5 font-mono text-[10px] font-bold tracking-[0.18em] text-[#f7dc94] uppercase">
            <Sparkles className="h-3 w-3" />
            {kicker}
          </span>

          <div className="gold-foil-text mt-2.5 font-serif text-lg font-black tracking-tight sm:text-xl">
            {headline}
          </div>

          {subtext ? (
            <p className="mt-1 text-xs leading-snug text-[#e8d9be]/90">{subtext}</p>
          ) : null}

          <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#fff3c4]/85 bg-gradient-to-b from-[#fae7a8] via-[#dfb14c] to-[#b58122] px-4 py-1.5 text-xs font-black tracking-wide text-[#1c1308] shadow-[0_6px_18px_rgba(245,158,11,0.4)] transition group-hover:brightness-110">
            <Theater className="h-3.5 w-3.5" />
            <span>Open Curtains</span>
          </span>
        </div>
      </button>
    </div>
  );
}
