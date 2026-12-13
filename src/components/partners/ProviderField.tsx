/**
 * The provider field: every matching provider placed by how fast it replies (across) and
 * how often it is on time (up), sized by rating. The top-left corner is where you want
 * to buy. Clicking a provider selects it for the request, the same as its card's Select.
 * Fictional companies, demo data.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { scaleLinear, scaleLog } from "d3-scale";

import type { Match } from "@/autopilot/matching";

export function ProviderField({
  matches,
  picks,
  focus,
  onFocus,
  onToggle,
}: {
  matches: Match[];
  picks: string[];
  focus: string | null;
  onFocus: (id: string | null) => void;
  onToggle: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(700);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setW(Math.max(320, e.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 250;
  const pad = { l: 46, r: 20, t: 16, b: 34 };
  const replies = matches.map((m) => Math.max(0.25, m.provider.responseHrs));
  const onTime = matches.map((m) => m.provider.onTimePct);
  const x = scaleLog()
    .domain([Math.min(0.25, ...replies) * 0.8, Math.max(8, ...replies) * 1.25])
    .range([pad.l, w - pad.r]);
  const y = scaleLinear()
    .domain([Math.min(80, ...onTime) - 2, 100])
    .range([H - pad.b, pad.t]);
  const r = scaleLinear().domain([3.5, 5]).range([5, 12]).clamp(true);
  const xt = [0.25, 0.5, 1, 2, 4, 8].filter(
    (t) => t >= x.domain()[0] && t <= x.domain()[1],
  );
  const fh = (h: number) => (h < 1 ? `${Math.round(h * 60)}m` : `${h}h`);
  const hovered = matches.find((m) => m.provider.id === focus);

  return (
    <div ref={ref} className="relative">
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={`${matches.length} providers by reply time and on-time record. Top left is best.`}
      >
        <defs>
          <linearGradient id="field-best" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1E8A63" stopOpacity={0.16} />
            <stop offset="55%" stopColor="#1E8A63" stopOpacity={0} />
          </linearGradient>
        </defs>
        <rect
          x={pad.l}
          y={pad.t}
          width={w - pad.l - pad.r}
          height={H - pad.t - pad.b}
          fill="url(#field-best)"
          rx={4}
        />
        <text
          x={pad.l + 8}
          y={pad.t + 15}
          fontSize={11}
          fontWeight={600}
          fill="#1E8A63"
        >
          Quick and dependable
        </text>
        {y.ticks(4).map((t) => (
          <g key={t}>
            <line
              x1={pad.l}
              x2={w - pad.r}
              y1={y(t)}
              y2={y(t)}
              stroke="rgb(28 35 33 / 0.08)"
            />
            <text
              x={pad.l - 8}
              y={y(t) + 4}
              textAnchor="end"
              fontSize={10.5}
              fill="#4b5450"
              className="num"
            >
              {t}%
            </text>
          </g>
        ))}
        {xt.map((t) => (
          <g key={t}>
            <line
              x1={x(t)}
              x2={x(t)}
              y1={pad.t}
              y2={H - pad.b}
              stroke="rgb(28 35 33 / 0.06)"
            />
            <text
              x={x(t)}
              y={H - pad.b + 16}
              textAnchor="middle"
              fontSize={10.5}
              fill="#4b5450"
              className="num"
            >
              {fh(t)}
            </text>
          </g>
        ))}
        <text
          x={w - pad.r}
          y={H - 3}
          textAnchor="end"
          fontSize={10.5}
          fill="#5a635e"
        >
          First reply (log scale) →
        </text>
        <text x={pad.l} y={10} fontSize={10.5} fill="#5a635e">
          ↑ On time, 90 days
        </text>
        {matches.map((m) => {
          const p = m.provider;
          const picked = picks.includes(p.id);
          const on = focus === p.id;
          return (
            <motion.circle
              key={p.id}
              initial={{ opacity: 0, r: 0 }}
              animate={{
                opacity: focus && !on ? 0.35 : 1,
                r: r(p.rating) + (on ? 3 : 0),
                cx: x(Math.max(0.25, p.responseHrs)),
                cy: y(p.onTimePct),
              }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              fill={picked ? "#2747B8" : "#fff"}
              stroke={picked ? "#2747B8" : "#1c2321"}
              strokeOpacity={picked ? 1 : 0.55}
              strokeWidth={1.5}
              style={{ cursor: "pointer" }}
              onPointerEnter={() => onFocus(p.id)}
              onPointerLeave={() => onFocus(null)}
              onClick={() => onToggle(p.id)}
            >
              <title>{p.name}</title>
            </motion.circle>
          );
        })}
      </svg>
      {hovered && (
        <div
          className="pointer-events-none absolute z-10 w-[210px] rounded-[6px] bg-[var(--graphite)] px-3 py-2 text-[12px] text-white shadow-[0_14px_30px_-12px_rgb(0_0_0/0.6)]"
          style={{
            left: Math.min(
              w - 220,
              Math.max(4, x(Math.max(0.25, hovered.provider.responseHrs)) + 14),
            ),
            top: Math.max(4, y(hovered.provider.onTimePct) - 30),
          }}
        >
          <div className="truncate font-semibold">{hovered.provider.name}</div>
          <div className="num mt-0.5 text-white/75">
            {hovered.provider.onTimePct}% on time · replies in{" "}
            {fh(hovered.provider.responseHrs)} ·{" "}
            {hovered.provider.rating.toFixed(1)}★
          </div>
          <div className="mt-0.5 text-white/60">
            {picks.includes(hovered.provider.id)
              ? "Selected. Click to remove."
              : "Click to select."}
          </div>
        </div>
      )}
    </div>
  );
}
