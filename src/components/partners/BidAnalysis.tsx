/**
 * The forwarder marketplace's instruments. Three views of the same bids, sharing one
 * highlighted bid:
 *
 * - BidRadar: five criteria on one web, each normalised across the bids on the table.
 * - BidFrontier: price against transit, with the trade-off frontier (no other bid is both
 *   cheaper and faster) and the contracted rate as a reference.
 * - BidBoard: the ranked board, with what each score is made of and the assign action.
 *
 * Every company and figure is fictional demo data.
 */
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import {
  BadgeCheck,
  Check,
  ChevronDown,
  Clock,
  Leaf,
  Lock,
  Star,
  Timer,
  TrendingDown,
  Award,
  Zap,
} from "lucide-react";
import { scaleLinear } from "d3-scale";
import { line, curveLinearClosed, curveStepAfter } from "d3-shape";

import {
  PARTNERS,
  type Badge,
  type PartnerId,
  type Priority,
  type Quote,
  type ScoredQuote,
  type Weights,
} from "@/data/partners";
import { showUsd } from "@/lib/money";

/** The validated light-ground series, in order. A bid keeps its hue whatever its rank. */
export const SERIES = ["#2747B8", "#B8690B", "#1E8A63", "#8E4FB0"];
export const PRIORITY_HEX: Record<Priority, string> = {
  cost: "#2747B8",
  speed: "#8E4FB0",
  carbon: "#1E8A63",
  reliability: "#B8690B",
};
export const PRIORITY_LABEL: Record<Priority, string> = {
  cost: "Cost",
  speed: "Speed",
  carbon: "Carbon",
  reliability: "Reliability",
};

export type Hue = Record<PartnerId, string>;
export const hueOf = (quotes: Quote[]): Hue =>
  Object.fromEntries(
    quotes.map((q, i) => [q.partner, SERIES[i % SERIES.length]]),
  ) as Hue;

function useWidth<T extends HTMLElement>(min = 280) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(480);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setW(Math.max(min, e.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w] as const;
}

/* --- Radar ---------------------------------------------------------------------------- */

interface Axis {
  key: string;
  label: string;
  raw: (q: Quote) => number;
  fmt: (v: number) => string;
  lower: boolean;
}

const AXES: Axis[] = [
  {
    key: "price",
    label: "Price",
    raw: (q) => q.priceUsd,
    fmt: (v) => showUsd(v, "USD"),
    lower: true,
  },
  {
    key: "transit",
    label: "Transit",
    raw: (q) => q.transitDays,
    fmt: (v) => `${v} d`,
    lower: true,
  },
  {
    key: "otp",
    label: "On time",
    raw: (q) => PARTNERS[q.partner].otp * 100,
    fmt: (v) => `${v.toFixed(0)}%`,
    lower: false,
  },
  {
    key: "customs",
    label: "Customs",
    raw: (q) => PARTNERS[q.partner].customsHrs,
    fmt: (v) => `${v.toFixed(1)} h`,
    lower: true,
  },
  {
    key: "demurrage",
    label: "Demurrage",
    raw: (q) => PARTNERS[q.partner].demurrageRate * 100,
    fmt: (v) => `${v.toFixed(1)}%`,
    lower: true,
  },
  {
    key: "carbon",
    label: "Carbon",
    raw: (q) => PARTNERS[q.partner].gPerTkm,
    fmt: (v) => `${v.toFixed(1)} g/t-km`,
    lower: true,
  },
];

export function BidRadar({
  quotes,
  hue,
  focus,
  onFocus,
  leader,
}: {
  quotes: Quote[];
  hue: Hue;
  focus: PartnerId | null;
  onFocus: (p: PartnerId | null) => void;
  leader: PartnerId;
}) {
  const [ref, w] = useWidth<HTMLDivElement>(260);
  const size = Math.min(w, 400);
  const c = size / 2;
  const R = c - 58;
  const n = AXES.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const norm = AXES.map((a) => {
    const vals = quotes.map(a.raw);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    // The worst bid sits a fifth of the way out, so every shape stays readable.
    return (q: Quote) =>
      0.2 +
      0.8 *
        (hi === lo
          ? 1
          : a.lower
            ? (hi - a.raw(q)) / (hi - lo)
            : (a.raw(q) - lo) / (hi - lo));
  });
  const pt = (i: number, r: number) =>
    [c + Math.cos(angle(i)) * R * r, c + Math.sin(angle(i)) * R * r] as const;
  const shape = (q: Quote) =>
    line<number>()
      .x((_, i) => pt(i, norm[i](q))[0])
      .y((_, i) => pt(i, norm[i](q))[1])
      .curve(curveLinearClosed)(AXES.map((_, i) => i)) ?? "";
  const order = [...quotes].sort((a) =>
    a.partner === (focus ?? leader) ? 1 : -1,
  );
  const shown = quotes.find((q) => q.partner === (focus ?? leader))!;

  return (
    <div ref={ref} className="relative flex justify-center">
      <svg
        width={size}
        height={size}
        role="img"
        aria-label={`Bids compared on ${AXES.map((a) => a.label).join(", ")}. Outer is better.`}
      >
        {[0.25, 0.5, 0.75, 1].map((r) => (
          <path
            key={r}
            d={
              line<number>()
                .x((_, i) => pt(i, r)[0])
                .y((_, i) => pt(i, r)[1])
                .curve(curveLinearClosed)(AXES.map((_, i) => i)) ?? ""
            }
            fill={r === 1 ? "rgb(28 35 33 / 0.025)" : "none"}
            stroke="rgb(28 35 33 / 0.12)"
            strokeDasharray={r === 1 ? undefined : "2 3"}
          />
        ))}
        {AXES.map((a, i) => {
          const [x, y] = pt(i, 1);
          const [lx, ly] = pt(i, 1.2);
          const v = a.raw(shown);
          return (
            <g key={a.key}>
              <line x1={c} y1={c} x2={x} y2={y} stroke="rgb(28 35 33 / 0.12)" />
              <text
                x={lx}
                y={ly - 4}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#1c2321"
              >
                {a.label}
              </text>
              <text
                x={lx}
                y={ly + 10}
                textAnchor="middle"
                fontSize={10.5}
                fill={hue[shown.partner]}
                className="num"
                fontWeight={600}
              >
                {a.fmt(v)}
              </text>
            </g>
          );
        })}
        {order.map((q) => {
          const on = q.partner === (focus ?? leader);
          return (
            <motion.path
              key={q.partner}
              d={shape(q)}
              initial={false}
              animate={{
                d: shape(q),
                fillOpacity: on ? 0.22 : focus ? 0.02 : 0.06,
                strokeOpacity: on ? 1 : focus ? 0.25 : 0.55,
              }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              fill={hue[q.partner]}
              stroke={hue[q.partner]}
              strokeWidth={on ? 2.25 : 1.5}
              strokeLinejoin="round"
              onPointerEnter={() => onFocus(q.partner)}
              onPointerLeave={() => onFocus(null)}
              style={{ cursor: "pointer" }}
            />
          );
        })}
        {AXES.map((_, i) => {
          const [x, y] = pt(i, norm[i](shown));
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={3.5}
              fill="#fff"
              stroke={hue[shown.partner]}
              strokeWidth={2}
              pointerEvents="none"
            />
          );
        })}
      </svg>
    </div>
  );
}

/* --- Frontier ------------------------------------------------------------------------- */

export function BidFrontier({
  scored,
  hue,
  focus,
  onFocus,
  contract,
}: {
  scored: ScoredQuote[];
  hue: Hue;
  focus: PartnerId | null;
  onFocus: (p: PartnerId | null) => void;
  contract: number;
}) {
  const [ref, w] = useWidth<HTMLDivElement>(300);
  const H = 300;
  const pad = { l: 62, r: 22, t: 20, b: 38 };
  const qs = scored.map((s) => s.quote);
  const xs = qs.map((q) => q.transitDays);
  const ys = [...qs.map((q) => q.priceUsd), contract];
  const x = scaleLinear()
    .domain([Math.min(...xs) - 2, Math.max(...xs) + 2])
    .range([pad.l, w - pad.r])
    .nice();
  const y = scaleLinear()
    .domain([Math.min(...ys) * 0.88, Math.max(...ys) * 1.08])
    .range([H - pad.b, pad.t])
    .nice();
  // A bid is on the frontier when no other bid is both cheaper and at least as fast.
  const front = qs
    .filter(
      (a) =>
        !qs.some(
          (b) =>
            b !== a &&
            b.priceUsd <= a.priceUsd &&
            b.transitDays <= a.transitDays &&
            (b.priceUsd < a.priceUsd || b.transitDays < a.transitDays),
        ),
    )
    .sort((a, b) => a.transitDays - b.transitDays);
  const frontPath =
    line<Quote>()
      .x((q) => x(q.transitDays))
      .y((q) => y(q.priceUsd))
      .curve(curveStepAfter)(front) ?? "";
  const r = (s: number) => 9 + (s / 100) * 13;

  return (
    <div ref={ref} className="relative">
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={`Price against transit days. ${front.length} bids are on the trade-off frontier.`}
      >
        <defs>
          <linearGradient id="frontier-zone" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#1E8A63" stopOpacity={0.12} />
            <stop offset="100%" stopColor="#1E8A63" stopOpacity={0} />
          </linearGradient>
        </defs>
        <rect
          x={pad.l}
          y={pad.t}
          width={w - pad.l - pad.r}
          height={H - pad.t - pad.b}
          fill="url(#frontier-zone)"
          rx={4}
        />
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
              x={pad.l - 10}
              y={y(t) + 4}
              textAnchor="end"
              fontSize={11}
              fill="#4b5450"
              className="num"
            >
              {showUsd(t, "USD")}
            </text>
          </g>
        ))}
        {x.ticks(6).map((t) => (
          <text
            key={t}
            x={x(t)}
            y={H - pad.b + 18}
            textAnchor="middle"
            fontSize={11}
            fill="#4b5450"
            className="num"
          >
            {t} d
          </text>
        ))}
        <text
          x={w - pad.r}
          y={H - 4}
          textAnchor="end"
          fontSize={10.5}
          fill="#5a635e"
        >
          Transit, days →
        </text>
        <text x={pad.l} y={12} fontSize={10.5} fill="#5a635e">
          ↑ All-in price
        </text>
        <line
          x1={pad.l}
          x2={w - pad.r}
          y1={y(contract)}
          y2={y(contract)}
          stroke="#1c2321"
          strokeOpacity={0.55}
          strokeDasharray="5 4"
        />
        <text
          x={w - pad.r - 4}
          y={y(contract) - 6}
          textAnchor="end"
          fontSize={11}
          fill="#1c2321"
          fontWeight={600}
        >
          Contract {showUsd(contract, "USD")}
        </text>
        <path
          d={frontPath}
          fill="none"
          stroke="#1E8A63"
          strokeWidth={2}
          strokeDasharray="1 0"
          strokeOpacity={0.7}
        />
        {scored.map((s) => {
          const q = s.quote;
          const on = focus === q.partner;
          const dim = focus && !on;
          const onFront = front.includes(q);
          return (
            <g
              key={q.partner}
              onPointerEnter={() => onFocus(q.partner)}
              onPointerLeave={() => onFocus(null)}
              style={{ cursor: "pointer" }}
              opacity={dim ? 0.35 : 1}
            >
              <motion.circle
                initial={false}
                animate={{
                  cx: x(q.transitDays),
                  cy: y(q.priceUsd),
                  r: r(s.score) + (on ? 3 : 0),
                }}
                transition={{ type: "spring", stiffness: 260, damping: 26 }}
                fill={hue[q.partner]}
                fillOpacity={0.18}
                stroke={hue[q.partner]}
                strokeWidth={onFront ? 2.5 : 1.5}
                strokeDasharray={onFront ? undefined : "3 2"}
              />
              <text
                x={x(q.transitDays)}
                y={y(q.priceUsd) + 4}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={700}
                fill={hue[q.partner]}
                className="num"
                pointerEvents="none"
              >
                {Math.round(s.score)}
              </text>
              <text
                x={x(q.transitDays) + r(s.score) + 6}
                y={y(q.priceUsd) + 4}
                fontSize={11.5}
                fontWeight={on ? 700 : 500}
                fill="#1c2321"
                pointerEvents="none"
              >
                {PARTNERS[q.partner].short}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-4 bg-[#1E8A63]" /> Frontier: nothing else
          is cheaper and faster
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-[1.5px] border-dashed border-[#4b5450]" />{" "}
          Beaten on both
        </span>
        <span>Bubble size and number: match score</span>
      </div>
    </div>
  );
}

/* --- Board ---------------------------------------------------------------------------- */

const BADGE_ICON: Record<Badge, typeof Award> = {
  "Best Value": TrendingDown,
  "Fastest Customs": Zap,
  "Lowest Carbon": Leaf,
  "Most Reliable": Award,
};

export function BidBoard({
  scored,
  weights,
  hue,
  badges,
  focus,
  onFocus,
  assigned,
  contract,
  lock,
  onAssign,
}: {
  scored: ScoredQuote[];
  weights: Weights;
  hue: Hue;
  badges: Partial<Record<PartnerId, Badge[]>>;
  focus: PartnerId | null;
  onFocus: (p: PartnerId | null) => void;
  assigned?: PartnerId;
  contract: number;
  lock: string | null;
  onAssign: (p: PartnerId) => void;
}) {
  const [open, setOpen] = useState<PartnerId | null>(null);
  const total =
    weights.cost + weights.speed + weights.carbon + weights.reliability || 1;
  const keys = Object.keys(PRIORITY_LABEL) as Priority[];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-collapse text-left">
        <thead>
          <tr className="text-[11px] text-subtle">
            <th className="w-10 py-2 pl-4 font-medium">#</th>
            <th className="py-2 font-medium">Forwarder</th>
            <th className="py-2 text-right font-medium">All-in</th>
            <th className="py-2 pl-4 text-right font-medium">Transit</th>
            <th className="py-2 pl-4 text-right font-medium">On time</th>
            <th className="py-2 pl-4 text-right font-medium">Customs</th>
            <th className="py-2 pl-4 text-center font-medium">CO₂e</th>
            <th className="w-[210px] py-2 pl-5 font-medium">
              Score, and what it is made of
            </th>
            <th className="w-[150px] py-2 pr-4" />
          </tr>
        </thead>
        <tbody>
          {scored.map((s, rank) => {
            const q = s.quote;
            const p = PARTNERS[q.partner];
            const isOpen = open === q.partner;
            const isAssigned = assigned === q.partner;
            const delta = q.priceUsd - contract;
            return (
              <Fragment key={q.partner}>
                <motion.tr
                  layout
                  transition={{ type: "spring", stiffness: 380, damping: 36 }}
                  onPointerEnter={() => onFocus(q.partner)}
                  onPointerLeave={() => onFocus(null)}
                  className={clsx(
                    "border-t border-[var(--color-hairline)] text-[13px] transition-colors",
                    focus === q.partner ? "bg-white" : "bg-transparent",
                    isAssigned &&
                      "bg-[color-mix(in_oklab,var(--lamp-green)_8%,transparent)]",
                  )}
                >
                  <td className="py-3 pl-4 align-middle">
                    <span
                      className={clsx(
                        "num grid h-7 w-7 place-items-center rounded-[5px] text-[12px] font-bold",
                        rank === 0
                          ? "bg-[var(--graphite)] text-white"
                          : "bg-[var(--enamel-deep)] text-ink",
                      )}
                    >
                      {rank + 1}
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <button
                      onClick={() => setOpen(isOpen ? null : q.partner)}
                      aria-expanded={isOpen}
                      className="flex items-center gap-2.5 text-left"
                    >
                      <span
                        className="h-8 w-1 rounded-full"
                        style={{ background: hue[q.partner] }}
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-semibold text-ink">
                          {p.name}
                          <ChevronDown
                            size={13}
                            className={clsx(
                              "text-subtle transition-transform",
                              isOpen && "rotate-180",
                            )}
                          />
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                          <Star
                            size={11}
                            className="fill-[#B8690B] text-[#B8690B]"
                          />
                          <span className="num text-ink">
                            {p.rating.toFixed(1)}
                          </span>
                          · {p.kind}
                        </span>
                      </span>
                    </button>
                    {!!badges[q.partner]?.length && (
                      <span className="mt-1.5 ml-3.5 flex flex-wrap gap-1">
                        {badges[q.partner]!.map((b) => {
                          const I = BADGE_ICON[b];
                          return (
                            <span
                              key={b}
                              className="inline-flex h-5 items-center gap-1 rounded-[4px] bg-[var(--enamel-deep)] px-1.5 text-[10.5px] font-semibold text-ink"
                            >
                              <I size={10} /> {b}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right align-middle">
                    <div className="num font-semibold text-ink">
                      {showUsd(q.priceUsd, "USD")}
                    </div>
                    <div
                      className={clsx(
                        "num text-[11px] font-semibold",
                        delta <= 0
                          ? "text-[var(--color-emerald)]"
                          : "text-[var(--color-amber)]",
                      )}
                    >
                      {delta <= 0 ? "−" : "+"}
                      {showUsd(Math.abs(delta), "USD")} vs contract
                    </div>
                  </td>
                  <td className="num py-3 pl-4 text-right align-middle text-ink">
                    {q.transitDays} d
                  </td>
                  <td className="num py-3 pl-4 text-right align-middle text-ink">
                    {(p.otp * 100).toFixed(0)}%
                  </td>
                  <td className="num py-3 pl-4 text-right align-middle text-ink">
                    {p.customsHrs.toFixed(1)} h
                  </td>
                  <td className="py-3 pl-4 text-center align-middle">
                    <span
                      className="num inline-grid h-6 w-6 place-items-center rounded-[4px] text-[11.5px] font-bold text-white"
                      style={{
                        background: {
                          A: "#1E8A63",
                          B: "#3d7a5c",
                          C: "#B8690B",
                          D: "#b3261e",
                        }[p.carbon],
                      }}
                      title={`${p.gPerTkm} g CO₂e per tonne-km`}
                    >
                      {p.carbon}
                    </span>
                  </td>
                  <td className="py-3 pl-5 align-middle">
                    <div className="flex items-center gap-2.5">
                      <span className="num w-7 text-right text-[15px] font-bold text-ink">
                        {Math.round(s.score)}
                      </span>
                      <span
                        className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--enamel-deep)]"
                        title={keys
                          .map(
                            (k) =>
                              `${PRIORITY_LABEL[k]}: ${((100 * weights[k] * s.parts[k]) / total).toFixed(0)}`,
                          )
                          .join(" · ")}
                      >
                        {keys.map((k) => (
                          <motion.span
                            key={k}
                            className="h-full"
                            style={{ background: PRIORITY_HEX[k] }}
                            initial={false}
                            animate={{
                              width: `${(100 * weights[k] * s.parts[k]) / total}%`,
                            }}
                            transition={{
                              duration: 0.5,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                          />
                        ))}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-right align-middle">
                    {isAssigned ? (
                      <span className="inline-flex h-9 items-center gap-1.5 rounded-[5px] bg-[var(--color-emerald)] px-3 text-[12.5px] font-semibold text-white">
                        <BadgeCheck size={15} /> Assigned
                      </span>
                    ) : (
                      <button
                        onClick={() => onAssign(q.partner)}
                        disabled={!!lock}
                        title={lock ?? `Assign ${p.name} as freight forwarder`}
                        className={clsx(
                          "inline-flex h-9 items-center gap-1.5 rounded-[5px] px-3 text-[12.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                          rank === 0
                            ? "lever-btn !h-9"
                            : "text-ink shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:bg-white",
                        )}
                      >
                        {lock ? <Lock size={13} /> : null}
                        {lock ? "Locked" : "Assign"}
                      </button>
                    )}
                  </td>
                </motion.tr>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <tr>
                      <td colSpan={9} className="p-0">
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{
                            duration: 0.28,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          className="overflow-hidden"
                        >
                          <div className="grid grid-cols-[1.2fr_1fr_1fr] gap-6 bg-white/70 px-[58px] py-4 text-[12.5px] max-lg:grid-cols-1">
                            <div>
                              <div className="font-semibold text-ink">
                                Score breakdown
                              </div>
                              <ul className="mt-2 space-y-1.5">
                                {keys.map((k) => (
                                  <li
                                    key={k}
                                    className="grid grid-cols-[86px_1fr_70px] items-center gap-2"
                                  >
                                    <span className="flex items-center gap-1.5 text-muted">
                                      <span
                                        className="h-2 w-2 rounded-[2px]"
                                        style={{ background: PRIORITY_HEX[k] }}
                                      />{" "}
                                      {PRIORITY_LABEL[k]}
                                    </span>
                                    <span className="h-1.5 overflow-hidden rounded-full bg-[var(--enamel-deep)]">
                                      <span
                                        className="block h-full rounded-full"
                                        style={{
                                          width: `${s.parts[k] * 100}%`,
                                          background: PRIORITY_HEX[k],
                                        }}
                                      />
                                    </span>
                                    <span className="num text-right text-ink">
                                      {(s.parts[k] * 100).toFixed(0)} ×{" "}
                                      {weights[k]}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                              <p className="mt-2 text-[11.5px] text-subtle">
                                Each criterion is ranked 0–100 against the other
                                bids, then weighted by your priorities.
                              </p>
                            </div>
                            <div>
                              <div className="font-semibold text-ink">
                                In the price
                              </div>
                              <ul className="mt-2 space-y-1">
                                {q.includes.map((x) => (
                                  <li
                                    key={x}
                                    className="flex items-center gap-1.5 text-muted"
                                  >
                                    <Check
                                      size={12}
                                      className="text-[var(--color-emerald)]"
                                      strokeWidth={3}
                                    />{" "}
                                    {x}
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <div className="space-y-1.5 text-muted">
                              <div className="font-semibold text-ink">
                                Terms and contact
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Clock size={12} /> Bid valid{" "}
                                <span className="num text-ink">
                                  {q.validH} h
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Timer size={12} /> Demurrage on{" "}
                                <span className="num text-ink">
                                  {(p.demurrageRate * 100).toFixed(1)}%
                                </span>{" "}
                                of boxes, 90 days
                              </div>
                              <div>
                                {p.contact.person}, {p.contact.title}
                              </div>
                              <div className="num">
                                {p.volume90d} shipments on the platform in 90
                                days
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      </td>
                    </tr>
                  )}
                </AnimatePresence>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
