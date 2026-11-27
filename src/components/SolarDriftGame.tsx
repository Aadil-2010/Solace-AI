import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Play, RotateCcw, Sparkles, X } from 'lucide-react';
import { solaceAudio } from '../utils/audioEngine';

interface SolarDriftGameProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleteQuest: () => void;
}

export function SolarDriftGame({
  isOpen,
  onClose,
  onCompleteQuest,
}: SolarDriftGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [sparksCollected, setSparksCollected] = useState(0);

  const targetYRef = useRef(150);
  const orbYRef = useRef(150);

  useEffect(() => {
    if (!isOpen) {
      setRunning(false);
      return;
    }
    setFinished(false);
    setSecondsLeft(60);
    setSparksCollected(0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !running) return;
    const countdown = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(countdown);
          setRunning(false);
          setFinished(true);
          solaceAudio.playSoftChime(660);
          onCompleteQuest();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(countdown);
  }, [isOpen, running, onCompleteQuest]);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let t = 0;
    const sparks: Array<{ x: number; y: number; r: number; collected: boolean }> = [];
    for (let i = 0; i < 6; i++) {
      sparks.push({
        x: 240 + i * 115,
        y: 80 + ((i * 53) % 150),
        r: 7,
        collected: false,
      });
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w') {
        targetYRef.current = Math.max(28, targetYRef.current - 26);
      } else if (e.key === 'ArrowDown' || e.key === 's') {
        targetYRef.current = Math.min(272, targetYRef.current + 26);
      }
    };
    window.addEventListener('keydown', handleKey);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      t += running ? 0.035 : 0.012;

      // Warm alabaster sky backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#FFFDF9');
      bg.addColorStop(1, '#FEF3C7');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Draw gentle rising sunset waves
      const waveConfigs = [
        { amp: 18, freq: 0.014, speed: 1.0, base: h * 0.62, color: 'rgba(251, 191, 36, 0.24)' },
        { amp: 24, freq: 0.01, speed: 1.4, base: h * 0.72, color: 'rgba(245, 158, 11, 0.24)' },
        { amp: 16, freq: 0.018, speed: 1.8, base: h * 0.83, color: 'rgba(234, 88, 12, 0.2)' },
      ];

      for (const wave of waveConfigs) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 6) {
          const y = wave.base + Math.sin(x * wave.freq + t * wave.speed) * wave.amp;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = wave.color;
        ctx.fill();
      }

      // Smoothly ease orb toward pointer/target
      orbYRef.current += (targetYRef.current - orbYRef.current) * 0.12;
      const orbX = 96;
      const orbY = orbYRef.current;

      // Move and render amber sparks
      if (running) {
        for (const s of sparks) {
          s.x -= 2.4;
          if (s.x < -20) {
            s.x = w + 40 + Math.random() * 80;
            s.y = 44 + Math.random() * (h - 110);
            s.collected = false;
          }
          if (!s.collected) {
            const dist = Math.hypot(s.x - orbX, s.y - orbY);
            if (dist < 26) {
              s.collected = true;
              setSparksCollected((c) => c + 1);
              solaceAudio.playSoftChime(587);
            }
          }
          if (!s.collected) {
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.fillStyle = '#F59E0B';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r + 5, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }
      }

      // Glowing solar orb
      const halo = ctx.createRadialGradient(orbX, orbY, 4, orbX, orbY, 32);
      halo.addColorStop(0, 'rgba(234, 88, 12, 0.55)');
      halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(orbX, orbY, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#EA580C';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(orbX - 4, orbY - 4, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FDE68A';
      ctx.fill();

      animId = window.requestAnimationFrame(draw);
    };

    animId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, running]);

  if (!isOpen) return null;

  const updatePointerY = (clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const relY = ((clientY - rect.top) / rect.height) * canvas.height;
    targetYRef.current = Math.max(24, Math.min(canvas.height - 28, relY));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Solar Drift 60-Second Mini-Game"
    >
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-[#F3F4F6] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F3F4F6] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#EA580C]">Dopamine-Reset Quest</p>
            <h3 className="font-display text-lg font-semibold text-[#1F2937]">
              Solar Drift · Ride Out the Wave
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-[#FFFDF9] flex items-center justify-center text-gray-500 cursor-pointer"
            aria-label="Close game"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between text-xs text-gray-600">
            <span>Move your cursor, finger, or Up/Down arrows to float through amber sparks.</span>
            <div className="flex items-center gap-4 font-mono-tabular font-semibold text-[#1F2937]">
              <span>Sparks: {sparksCollected}</span>
              <span className="text-[#EA580C]">{secondsLeft}s</span>
            </div>
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-[#F3F4F6] bg-[#FFFDF9]">
            <canvas
              ref={canvasRef}
              width={640}
              height={300}
              onMouseMove={(e) => running && updatePointerY(e.clientY)}
              onTouchMove={(e) => {
                if (!running || !e.touches[0]) return;
                updatePointerY(e.touches[0].clientY);
              }}
              onClick={(e) => running && updatePointerY(e.clientY)}
              className="w-full h-auto block touch-none cursor-ns-resize"
            />

            {!running && !finished && (
              <div className="absolute inset-0 bg-white/75 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center space-y-4">
                <p className="text-sm text-gray-700 max-w-sm">
                  Urges peak and fade within a minute. Drift gently with the orb for 60 seconds
                  to complete this daily reset quest.
                </p>
                <button
                  type="button"
                  onClick={() => setRunning(true)}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>Start 60s Drift</span>
                </button>
              </div>
            )}

            {finished && (
              <div className="absolute inset-0 bg-white/90 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center space-y-4">
                <CheckCircle2 className="w-10 h-10 text-emerald-600" />
                <div>
                  <h4 className="font-display text-lg font-semibold text-[#1F2937]">
                    Wave Complete · Quest Logged
                  </h4>
                  <p className="text-sm text-gray-600 mt-1">
                    You rode out the full 60 seconds and gathered {sparksCollected} calm sparks.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFinished(false);
                      setSecondsLeft(60);
                      setSparksCollected(0);
                      setRunning(true);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-sm font-medium text-gray-700 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Drift Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Done</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
