import { useEffect, useRef, useState } from 'react';

export interface Bar {
  key: string;
  label: string; // x-axis label (may be '')
  value: number;
  title: string; // tooltip title
}

/** Responsive SVG bar chart with goal line and tap/hover tooltip. */
export function BarChart({ bars, goal, color, unit, format, height = 200 }: { bars: Bar[]; goal?: number; color: string; unit: string; format: (v: number) => string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(320);
  const [sel, setSel] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 320));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setSel(null), [bars.length]);

  const padL = 38, padR = 6, padT = 10, padB = 22;
  const iw = Math.max(10, w - padL - padR);
  const ih = height - padT - padB;
  const maxV = Math.max(goal ?? 0, ...bars.map((b) => b.value), 1);
  const step = niceStep(maxV / 4);
  const top = Math.ceil(maxV / step) * step;
  const y = (v: number) => padT + ih - (v / top) * ih;
  const slot = iw / Math.max(1, bars.length);
  const bw = Math.max(2, Math.min(28, slot * 0.62));
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  const labelEvery = Math.ceil(bars.length / Math.max(1, Math.floor(iw / 34)));

  const pick = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const i = Math.floor((clientX - r.left - padL) / slot);
    if (i >= 0 && i < bars.length) setSel(i);
  };

  const s = sel != null ? bars[sel] : null;
  return (
    <div>
      <svg
        ref={ref}
        className="chart"
        style={{ height }}
        role="img"
        aria-label={`Balkendiagramm, ${bars.length} Tage`}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) pick(e.clientX);
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end">{compact(t)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = padL + i * slot + (slot - bw) / 2;
          const h = Math.max(b.value > 0 ? 2 : 0, padT + ih - y(b.value));
          return (
            <g key={b.key}>
              <rect
                x={x} y={padT + ih - h} width={bw} height={h} rx={Math.min(6, bw / 2)}
                fill={color} opacity={sel == null || sel === i ? 1 : 0.35}
                style={{ transition: 'height .6s cubic-bezier(.2,.8,.2,1), y .6s cubic-bezier(.2,.8,.2,1), opacity .2s' }}
              />
              {b.label && i % labelEvery === 0 && (
                <text x={x + bw / 2} y={height - 6} textAnchor="middle">{b.label}</text>
              )}
            </g>
          );
        })}
        {goal != null && goal > 0 && (
          <g>
            <line x1={padL} x2={w - padR} y1={y(goal)} y2={y(goal)} stroke="var(--ink)" strokeOpacity={0.55} strokeDasharray="4 4" strokeWidth={1.5} />
            <text x={w - padR} y={y(goal) - 5} textAnchor="end" style={{ fill: 'var(--ink2)', fontWeight: 600 }}>Ziel</text>
          </g>
        )}
      </svg>
      <div className="tip" aria-live="polite">
        {s ? (
          <>
            {s.title}: <b>{format(s.value)} {unit}</b>
          </>
        ) : (
          'Tippe auf einen Balken für Details.'
        )}
      </div>
    </div>
  );
}

function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(x, 1e-9)));
  const m = x / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

function compact(v: number) {
  if (v >= 10000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace('.0', '').replace('.', ',')}k`;
  return String(Math.round(v * 10) / 10).replace('.', ',');
}
