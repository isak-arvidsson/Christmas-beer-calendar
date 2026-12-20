import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface SnowfallOverlayProps {
  /** Timestamp (ms) until which active snowfall should run; null/0 when inactive */
  activeUntil: number | null;
  onComplete: () => void;
}

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  speedX: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  opacity: number;
  warmTint: boolean;
}

const FLAKE_COUNT = 95;
const FADE_OUT_MS = 1200;

function createFlake(width: number, height: number, spawnAboveOnly: boolean): Snowflake {
  const depth = Math.random(); // 0 = far/small, 1 = close/larger
  return {
    x: Math.random() * width,
    y: spawnAboveOnly ? -10 - Math.random() * 60 : Math.random() * height * 0.45 - 40,
    radius: 1.2 + depth * 3.1,
    speedY: 36 + depth * 72,
    speedX: (Math.random() - 0.5) * 14,
    swayAmp: 10 + Math.random() * 22,
    swayFreq: 0.6 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
    opacity: 0.35 + depth * 0.55,
    warmTint: Math.random() < 0.14,
  };
}

export const SnowfallOverlay: React.FC<SnowfallOverlayProps> = ({ activeUntil, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeUntilRef = useRef<number | null>(activeUntil);
  const onCompleteRef = useRef(onComplete);

  activeUntilRef.current = activeUntil;
  onCompleteRef.current = onComplete;

  const isVisible = activeUntil !== null;

  useEffect(() => {
    if (!isVisible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const flakes: Snowflake[] = Array.from({ length: FLAKE_COUNT }, () =>
      createFlake(width, height, false)
    );

    let rafId = 0;
    let lastTime = performance.now();
    let elapsedSec = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsedSec += dt;

      const endTimestamp = activeUntilRef.current ?? 0;
      const remainingMs = endTimestamp - Date.now();
      const isFadingOut = remainingMs <= 0;

      // Global opacity fades smoothly over FADE_OUT_MS after the 10-second timer finishes
      const globalAlpha = isFadingOut
        ? Math.max(0, 1 + remainingMs / FADE_OUT_MS)
        : Math.min(1, elapsedSec * 3.2);

      if (isFadingOut && globalAlpha <= 0) {
        ctx.clearRect(0, 0, width, height);
        onCompleteRef.current();
        return;
      }

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.y += f.speedY * dt;
        f.x += (f.speedX + Math.sin(elapsedSec * f.swayFreq + f.phase) * f.swayAmp) * dt;

        // Wrap horizontally
        if (f.x > width + 16) f.x = -16;
        else if (f.x < -16) f.x = width + 16;

        // Recycle at top only while actively snowing
        if (f.y > height + 16) {
          if (!isFadingOut) {
            flakes[i] = createFlake(width, height, true);
          }
          continue;
        }

        const alpha = f.opacity * globalAlpha;
        if (alpha <= 0.01) continue;

        const r = f.radius;
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r * 2.1);
        if (f.warmTint) {
          grad.addColorStop(0, `rgba(254, 243, 199, ${alpha})`);
          grad.addColorStop(0.55, `rgba(254, 243, 199, ${alpha * 0.45})`);
          grad.addColorStop(1, 'rgba(254, 243, 199, 0)');
        } else {
          grad.addColorStop(0, `rgba(248, 250, 252, ${alpha})`);
          grad.addColorStop(0.55, `rgba(226, 232, 240, ${alpha * 0.45})`);
          grad.addColorStop(1, 'rgba(226, 232, 240, 0)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, r * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isVisible]);

  if (!isVisible || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 pointer-events-none"
    />,
    document.body
  );
};
