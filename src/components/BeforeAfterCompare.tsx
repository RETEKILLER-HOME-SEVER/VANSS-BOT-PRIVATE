import { useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';

interface BeforeAfterCompareProps {
  beforeUrl: string;
  afterUrl: string;
  alt: string;
}

export function BeforeAfterCompare({
  beforeUrl,
  afterUrl,
  alt,
}: BeforeAfterCompareProps) {
  const [position, setPosition] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.min(100, Math.max(0, Math.round(pct * 10) / 10)));
  };

  return (
    <div className="w-full flex flex-col gap-3">
      <div
        ref={containerRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) {
            updateFromClientX(e.clientX);
          }
        }}
        className="relative w-full max-h-[580px] aspect-auto overflow-hidden rounded-lg border border-[#1E293B] bg-[#090D16] select-none cursor-ew-resize flex items-center justify-center"
      >
        <img
          src={afterUrl}
          alt={`${alt} — sesudah`}
          referrerPolicy="no-referrer"
          className="block max-h-[580px] w-full object-contain pointer-events-none"
        />

        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={`${alt} — sebelum`}
            referrerPolicy="no-referrer"
            className="block w-full h-full object-contain"
          />
        </div>

        <div
          className="absolute inset-y-0 w-px bg-cyan-400 pointer-events-none"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-md bg-[#090D16]/90 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-sm">
            <MoveHorizontal className="w-4 h-4" />
          </div>
        </div>

        <div className="absolute top-3 left-3 px-2 py-1 rounded bg-[#090D16]/85 border border-[#1E293B] text-xs font-mono text-[#94A3B8] pointer-events-none">
          Sebelum
        </div>
        <div className="absolute top-3 right-3 px-2 py-1 rounded bg-[#090D16]/85 border border-[#1E293B] text-xs font-mono text-cyan-300 pointer-events-none">
          Sesudah
        </div>
      </div>

      <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
        <span className="font-mono tabular-nums whitespace-nowrap">
          Pembanding: {Math.round(position)}%
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="Geser perbandingan sebelum dan sesudah"
          className="w-full accent-cyan-500 cursor-pointer"
        />
      </div>
    </div>
  );
}
