import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Flame,
  Leaf,
  RotateCcw,
  Sparkles,
  Sun,
  Waves,
  X,
} from 'lucide-react';
import { solaceAudio } from '../utils/audioEngine';

interface GameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: () => void;
}

/* ---------------- 1. ZEN STONE BALANCE (CANVAS) ---------------- */
export function ZenStoneGame({ isOpen, onClose, onComplete }: GameModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stonesStacked, setStonesStacked] = useState(0);
  const [toppled, setToppled] = useState(false);
  const [won, setWon] = useState(false);

  const stateRef = useRef({
    stack: [{ x: 300, y: 270, w: 120, h: 26, color: '#D6CFC2' }],
    sliderX: 300,
    dir: 1,
    speed: 2.3,
  });

  useEffect(() => {
    if (!isOpen) return;
    setStonesStacked(0);
    setToppled(false);
    setWon(false);
    stateRef.current = {
      stack: [{ x: 300, y: 270, w: 124, h: 26, color: '#D6CFC2' }],
      sliderX: 300,
      dir: 1,
      speed: 2.3,
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      const st = stateRef.current;

      ctx.fillStyle = '#FFFDF9';
      ctx.fillRect(0, 0, w, h);

      // Subtle horizon line
      ctx.strokeStyle = '#F3EFE6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(40, 285);
      ctx.lineTo(w - 40, 285);
      ctx.stroke();

      // Draw stacked stones
      for (const stone of st.stack) {
        ctx.fillStyle = stone.color;
        ctx.beginPath();
        ctx.roundRect(stone.x - stone.w / 2, stone.y - stone.h / 2, stone.w, stone.h, 12);
        ctx.fill();
        ctx.strokeStyle = 'rgba(31, 41, 55, 0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (!toppled && !won) {
        st.sliderX += st.dir * st.speed;
        if (st.sliderX > w - 80 || st.sliderX < 80) {
          st.dir *= -1;
        }
        const topStone = st.stack[st.stack.length - 1];
        const nextW = Math.max(46, topStone.w - 8);
        const nextY = topStone.y - 34;

        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.roundRect(st.sliderX - nextW / 2, nextY - 12, nextW, 24, 11);
        ctx.fill();
      }

      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(animId);
  }, [isOpen, toppled, won]);

  if (!isOpen) return null;

  const dropStone = () => {
    if (toppled || won) return;
    const st = stateRef.current;
    const top = st.stack[st.stack.length - 1];
    const nextW = Math.max(46, top.w - 8);
    const offset = Math.abs(st.sliderX - top.x);

    if (offset > top.w * 0.45) {
      setToppled(true);
      solaceAudio.playSoftChime(280);
      return;
    }

    const palette = ['#E7DFD3', '#FCD34D', '#FDBA74', '#E5DDD0', '#F59E0B'];
    const nextY = top.y - 25;
    st.stack.push({
      x: st.sliderX,
      y: nextY,
      w: nextW,
      h: 24,
      color: palette[st.stack.length % palette.length],
    });
    st.speed = Math.min(4.6, st.speed + 0.25);

    const nextCount = st.stack.length - 1;
    setStonesStacked(nextCount);
    solaceAudio.playSoftChime(440 + nextCount * 35);

    if (nextCount >= 7) {
      setWon(true);
      onComplete();
    }
  };

  const resetGame = () => {
    setStonesStacked(0);
    setToppled(false);
    setWon(false);
    stateRef.current = {
      stack: [{ x: 300, y: 270, w: 124, h: 26, color: '#D6CFC2' }],
      sliderX: 300,
      dir: 1,
      speed: 2.3,
    };
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-[#F3F4F6] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F3F4F6] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#EA580C]">Focus &amp; Patience</p>
            <h3 className="font-display text-lg font-semibold text-[#1F2937]">
              Zen Stone Balance · {stonesStacked} / 7 Stones
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-[#FFFDF9] flex items-center justify-center text-gray-500 cursor-pointer"
            aria-label="Close Zen Stone game"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-gray-600">
            Tap &ldquo;Place Stone&rdquo; or click the canvas when the amber stone aligns over the
            cairn. Stack 7 balanced stones to finish.
          </p>

          <div className="relative rounded-2xl overflow-hidden border border-[#F3F4F6]">
            <canvas
              ref={canvasRef}
              width={600}
              height={300}
              onClick={dropStone}
              className="w-full h-auto block cursor-pointer"
            />
            {(toppled || won) && (
              <div className="absolute inset-0 bg-white/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center space-y-3">
                {won ? (
                  <>
                    <CheckCircle2 className="w-10 h-10 text-emerald-600" />
                    <p className="font-display text-lg font-semibold text-[#1F2937]">
                      Cairn Balanced · Quest Complete
                    </p>
                  </>
                ) : (
                  <p className="font-display text-base font-semibold text-[#1F2937]">
                    Stone slipped—take a calm breath and try again.
                  </p>
                )}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={resetGame}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Play Again</span>
                  </button>
                  {won && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {!toppled && !won && (
            <button
              type="button"
              onClick={dropStone}
              className="w-full min-h-[44px] rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold cursor-pointer"
            >
              Place Stone
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 2. CALM HORIZON MATCH ---------------- */
const CARD_SYMBOLS = [
  { key: 'sun', label: 'Sun', Icon: Sun },
  { key: 'leaf', label: 'Leaf', Icon: Leaf },
  { key: 'waves', label: 'Wave', Icon: Waves },
  { key: 'flame', label: 'Warmth', Icon: Flame },
  { key: 'compass', label: 'North', Icon: Compass },
  { key: 'spark', label: 'Calm', Icon: Sparkles },
];

export function HorizonMatchGame({ isOpen, onClose, onComplete }: GameModalProps) {
  const [deck, setDeck] = useState<Array<{ uid: number; key: string; flipped: boolean; matched: boolean }>>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [completed, setCompleted] = useState(false);

  const initDeck = () => {
    const doubled = [...CARD_SYMBOLS, ...CARD_SYMBOLS]
      .map((item, idx) => ({
        uid: idx,
        key: item.key,
        flipped: false,
        matched: false,
        sort: Math.random(),
      }))
      .sort((a, b) => a.sort - b.sort)
      .map(({ uid, key, flipped, matched }) => ({ uid, key, flipped, matched }));
    setDeck(doubled);
    setSelected([]);
    setMoves(0);
    setCompleted(false);
  };

  useEffect(() => {
    if (isOpen) initDeck();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFlip = (index: number) => {
    if (completed || selected.length >= 2) return;
    const card = deck[index];
    if (!card || card.flipped || card.matched) return;

    const updated = deck.map((c, i) => (i === index ? { ...c, flipped: true } : c));
    const nextSel = [...selected, index];
    setDeck(updated);
    setSelected(nextSel);

    if (nextSel.length === 2) {
      setMoves((m) => m + 1);
      const [firstIdx, secondIdx] = nextSel;
      if (updated[firstIdx].key === updated[secondIdx].key) {
        solaceAudio.playSoftChime(587);
        const matchedDeck = updated.map((c, i) =>
          i === firstIdx || i === secondIdx ? { ...c, matched: true } : c
        );
        setDeck(matchedDeck);
        setSelected([]);
        if (matchedDeck.every((c) => c.matched)) {
          setCompleted(true);
          onComplete();
        }
      } else {
        window.setTimeout(() => {
          setDeck((curr) =>
            curr.map((c, i) =>
              i === firstIdx || i === secondIdx ? { ...c, flipped: false } : c
            )
          );
          setSelected([]);
        }, 650);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#F3F4F6] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F3F4F6] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#EA580C]">Unhurried Memory Focus</p>
            <h3 className="font-display text-lg font-semibold text-[#1F2937]">
              Calm Horizon Match · {moves} Moves
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-[#FFFDF9] flex items-center justify-center text-gray-500 cursor-pointer"
            aria-label="Close match game"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-4 gap-3">
            {deck.map((card, idx) => {
              const meta = CARD_SYMBOLS.find((s) => s.key === card.key);
              const Icon = meta?.Icon || Sun;
              const revealed = card.flipped || card.matched;
              return (
                <button
                  key={card.uid}
                  type="button"
                  onClick={() => handleFlip(idx)}
                  className={`aspect-square rounded-2xl border flex items-center justify-center transition-all cursor-pointer ${
                    card.matched
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : revealed
                        ? 'bg-amber-50 border-[#F59E0B] text-[#EA580C]'
                        : 'bg-[#FFFDF9] border-[#E5E7EB] hover:border-[#F59E0B] text-gray-300'
                  }`}
                  aria-label={revealed ? meta?.label : 'Hidden tile'}
                >
                  {revealed ? <Icon className="w-7 h-7" /> : <span className="text-lg">·</span>}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={initDeck}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
            {completed && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
              >
                All Pairs Matched · Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 3. BREATH FIREFLY GARDEN (CANVAS) ---------------- */
export function FireflyBreathGame({ isOpen, onClose, onComplete }: GameModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const holdingRef = useRef(false);
  const [gathered, setGathered] = useState(0);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setGathered(0);
    setFinished(false);
    holdingRef.current = false;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const fireflies = Array.from({ length: 12 }, (_, i) => ({
      x: 50 + ((i * 47) % 500),
      y: 40 + ((i * 61) % 210),
      vx: (Math.random() - 0.5) * 1.1,
      vy: (Math.random() - 0.5) * 1.1,
      captured: false,
    }));
    const lantern = { x: 300, y: 150, radius: 24 };

    const loop = () => {
      const w = canvas.width;
      const h = canvas.height;

      ctx.fillStyle = '#1F2937';
      ctx.fillRect(0, 0, w, h);

      // Lantern expands softly when holding breath/pointer
      const targetR = holdingRef.current ? 56 : 24;
      lantern.radius += (targetR - lantern.radius) * 0.1;

      const glow = ctx.createRadialGradient(
        lantern.x,
        lantern.y,
        4,
        lantern.x,
        lantern.y,
        lantern.radius * 1.9
      );
      glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
      glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lantern.x, lantern.y, lantern.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(lantern.x, lantern.y, 16, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();

      let count = 0;
      for (const f of fireflies) {
        if (f.captured) {
          count++;
          continue;
        }
        if (holdingRef.current) {
          f.x += (lantern.x - f.x) * 0.032;
          f.y += (lantern.y - f.y) * 0.032;
        } else {
          f.x += f.vx;
          f.y += f.vy;
          if (f.x < 24 || f.x > w - 24) f.vx *= -1;
          if (f.y < 24 || f.y > h - 24) f.vy *= -1;
        }

        const dist = Math.hypot(f.x - lantern.x, f.y - lantern.y);
        if (dist < 22) {
          f.captured = true;
          count++;
          setGathered(count);
          solaceAudio.playSoftChime(520 + count * 28);
          if (count >= fireflies.length) {
            setFinished(true);
            onComplete();
          }
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#FDE68A';
        ctx.fill();
      }

      animId = window.requestAnimationFrame(loop);
    };

    animId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(animId);
  }, [isOpen, onComplete]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-[#F3F4F6] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F3F4F6] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#EA580C]">Breath Rhythm Game</p>
            <h3 className="font-display text-lg font-semibold text-[#1F2937]">
              Breath Firefly Garden · {gathered} / 12 Gathered
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-[#FFFDF9] flex items-center justify-center text-gray-500 cursor-pointer"
            aria-label="Close firefly game"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-gray-600">
            Press and hold while inhaling slowly to draw fireflies toward the warm lantern.
            Release gently on your exhale.
          </p>

          <div className="relative rounded-2xl overflow-hidden border border-[#F3F4F6]">
            <canvas
              ref={canvasRef}
              width={600}
              height={300}
              onMouseDown={() => {
                holdingRef.current = true;
              }}
              onMouseUp={() => {
                holdingRef.current = false;
              }}
              onMouseLeave={() => {
                holdingRef.current = false;
              }}
              onTouchStart={() => {
                holdingRef.current = true;
              }}
              onTouchEnd={() => {
                holdingRef.current = false;
              }}
              className="w-full h-auto block touch-none cursor-pointer"
            />
            {finished && (
              <div className="absolute inset-0 bg-white/90 flex flex-col items-center justify-center p-6 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-emerald-600" />
                <p className="font-display text-lg font-semibold text-[#1F2937]">
                  Garden Illuminated · Quest Logged
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
                >
                  Return
                </button>
              </div>
            )}
          </div>

          {!finished && (
            <button
              type="button"
              onMouseDown={() => {
                holdingRef.current = true;
              }}
              onMouseUp={() => {
                holdingRef.current = false;
              }}
              onMouseLeave={() => {
                holdingRef.current = false;
              }}
              onTouchStart={() => {
                holdingRef.current = true;
              }}
              onTouchEnd={() => {
                holdingRef.current = false;
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#EA580C] active:bg-[#C2410C] text-white text-sm font-semibold cursor-pointer select-none"
            >
              Hold to Draw Fireflies (Inhale)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
