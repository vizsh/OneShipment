/**
 * Two money instruments.
 *
 * CostWaterfall: how one shipment's logistics cost builds up, line by line, to its total,
 * read in rupees or as a share of the cargo's value, against the median of the book.
 *
 * CostMap: every shipment in the book placed by what moving it costs as a share of its
 * value (across) and per kilo (up), sized by weight. Lean shipments sit bottom left.
 */
import { useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { scaleLinear, scaleLog, scaleSqrt } from "d3-scale";

import type { PortfolioRow } from "@/components/dash/usePortfolio";
import { COST_CURRENCY, type CostCategory } from "@/data/finance";
import { showUsd, showUsdCompact } from "@/lib/money";

function useWidth(min = 300) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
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

const sumCosts = (c: Record<CostCategory, number>) =>
  c.freight + c.insurance + c.customs + c.inland + c.port;

/* --- Waterfall ------------------------------------------------------------------------ */

const STEPS: { key: CostCategory | "delay"; label: string; hex: string }[] = [
  { key: "freight", label: "Freight", hex: "#2747B8" },
  { key: "insurance", label: "Insurance", hex: "#5b74c9" },
  { key: "customs", label: "Customs & CHA", hex: "#B8690B" },
  { key: "inland", label: "Inland haulage", hex: "#1E8A63" },
  { key: "port", label: "Port & THC", hex: "#4fa585" },
  { key: "delay", label: "Delay charges", hex: "#8E4FB0" },
];

type Read = "inr" | "share";

export function CostWaterfall({
  title,
  costs,
  valueUsd,
  delayUsd,
  bookMedianShare,
}: {
  title: string;
  costs: Record<CostCategory, number>;
  valueUsd: number;
  delayUsd: number;
  bookMedianShare: number;
}) {
  const [ref, w] = useWidth(320);
  const [read, setRead] = useState<Read>("inr");
  const [on, setOn] = useState<number | null>(null);
  const H = 290;
  const pad = { l: 64, r: 16, t: 24, b: 46 };
  const vals = STEPS.map((s) => (s.key === "delay" ? delayUsd : costs[s.key]));
  const total = vals.reduce((a, b) => a + b, 0);
  const k = (usd: number) => (read === "inr" ? usd : (usd / valueUsd) * 100);
  const max = Math.max(k(total), read === "share" ? bookMedianShare : 0) * 1.12;
  const y = scaleLinear()
    .domain([0, max])
    .range([H - pad.b, pad.t])
    .nice(5);
  const n = STEPS.length + 1;
  const slot = (w - pad.l - pad.r) / n;
  const bw = Math.min(54, slot * 0.62);
  const bx = (i: number) => pad.l + i * slot + (slot - bw) / 2;
  let run = 0;
  const bars = vals.map((v, i) => {
    const from = run;
    run += v;
    return { ...STEPS[i], v, from, to: run };
  });
  const fmt = (usd: number) =>
    read === "inr"
      ? showUsdCompact(usd)
      : `${((usd / valueUsd) * 100).toFixed(2)}%`;
  const tick = (t: number) =>
    read === "inr" ? showUsdCompact(t / 1) : `${t.toFixed(1)}%`;
  const pick =
    on === null
      ? null
      : on < bars.length
        ? bars[on]
        : {
            label: "Landed logistics cost",
            v: total,
            hex: "#1c2321",
            key: "total" as const,
          };

  return (
    <section
      className="glass min-w-0 rounded-[8px] px-6 pt-5 pb-4"
      aria-label="Cost build-up"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold text-ink">
            How the cost builds up
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            {title}: <span className="num text-ink">{showUsd(total)}</span> to
            move,{" "}
            <span className="num text-ink">
              {((total / valueUsd) * 100).toFixed(2)}%
            </span>{" "}
            of the cargo’s value
          </p>
        </div>
        <div
          className="well flex w-fit gap-0.5 p-0.5"
          role="radiogroup"
          aria-label="Read as"
        >
          {(
            [
              ["inr", "Rupees"],
              ["share", "Share of value"],
            ] as [Read, string][]
          ).map(([id, l]) => (
            <button
              key={id}
              role="radio"
              aria-checked={read === id}
              onClick={() => setRead(id)}
              className={clsx(
                "h-8 rounded-[5px] px-3 text-[12.5px] font-semibold transition-colors",
                read === id
                  ? "bg-white text-ink shadow-[0_1px_2px_rgb(28_35_33/0.22)]"
                  : "text-muted hover:text-ink",
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </header>
      <div
        ref={ref}
        className="relative mt-3"
        onPointerLeave={() => setOn(null)}
      >
        <svg
          width={w}
          height={H}
          role="img"
          aria-label={`Cost build-up. ${bars.map((b) => `${b.label} ${fmt(b.v)}`).join(", ")}. Total ${fmt(total)}.`}
        >
          {y.ticks(5).map((t) => (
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
                {tick(t)}
              </text>
            </g>
          ))}
          {read === "share" && (
            <g>
              <line
                x1={pad.l}
                x2={w - pad.r}
                y1={y(bookMedianShare)}
                y2={y(bookMedianShare)}
                stroke="#1c2321"
                strokeOpacity={0.6}
                strokeDasharray="5 4"
              />
              <text
                x={pad.l + 6}
                y={y(bookMedianShare) - 6}
                fontSize={11}
                fontWeight={600}
                fill="#1c2321"
              >
                Median across the book, {bookMedianShare.toFixed(2)}%
              </text>
            </g>
          )}
          {bars.map((b, i) => {
            const top = y(k(b.to));
            const h = Math.max(b.v > 0 ? 2 : 0, y(k(b.from)) - top);
            return (
              <g
                key={b.key}
                onPointerEnter={() => setOn(i)}
                style={{ cursor: "default" }}
              >
                <rect
                  x={pad.l + i * slot}
                  y={pad.t}
                  width={slot}
                  height={H - pad.t - pad.b}
                  fill="transparent"
                />
                <motion.rect
                  initial={false}
                  animate={{ y: top, height: h }}
                  transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  x={bx(i)}
                  width={bw}
                  rx={3}
                  fill={b.hex}
                  fillOpacity={on === null || on === i ? 1 : 0.4}
                />
                {i < bars.length && (
                  <motion.line
                    initial={false}
                    animate={{ y1: top, y2: top }}
                    x1={bx(i) + bw}
                    x2={bx(i + 1)}
                    stroke="#1c2321"
                    strokeOpacity={0.35}
                    strokeDasharray="2 2"
                    transition={{ duration: 0.5 }}
                  />
                )}
                <text
                  x={bx(i) + bw / 2}
                  y={top - 6}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={600}
                  fill="#1c2321"
                  className="num"
                >
                  {b.v > 0 ? fmt(b.v) : "—"}
                </text>
                <text
                  x={bx(i) + bw / 2}
                  y={H - pad.b + 16}
                  textAnchor="middle"
                  fontSize={10.5}
                  fill="#1c2321"
                >
                  {b.label.split(" ")[0]}
                </text>
                <text
                  x={bx(i) + bw / 2}
                  y={H - pad.b + 29}
                  textAnchor="middle"
                  fontSize={10}
                  fill="#5a635e"
                >
                  {b.key === "delay" ? "USD" : COST_CURRENCY[b.key]}
                </text>
              </g>
            );
          })}
          <g onPointerEnter={() => setOn(bars.length)}>
            <rect
              x={pad.l + bars.length * slot}
              y={pad.t}
              width={slot}
              height={H - pad.t - pad.b}
              fill="transparent"
            />
            <motion.rect
              initial={false}
              animate={{ y: y(k(total)), height: y(0) - y(k(total)) }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              x={bx(bars.length)}
              width={bw}
              rx={3}
              fill="#1c2321"
            />
            <text
              x={bx(bars.length) + bw / 2}
              y={y(k(total)) - 6}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill="#1c2321"
              className="num"
            >
              {fmt(total)}
            </text>
            <text
              x={bx(bars.length) + bw / 2}
              y={H - pad.b + 16}
              textAnchor="middle"
              fontSize={10.5}
              fontWeight={700}
              fill="#1c2321"
            >
              Total
            </text>
          </g>
        </svg>
        {pick && (
          <div className="pointer-events-none absolute top-0 right-0 w-[200px] rounded-[6px] bg-[var(--graphite)] px-3 py-2 text-[12px] text-white shadow-[0_14px_30px_-12px_rgb(0_0_0/0.6)]">
            <div className="flex items-center gap-1.5 font-semibold">
              <span
                className="h-2.5 w-2.5 rounded-[2px]"
                style={{
                  background: pick.hex === "#1c2321" ? "#f3f4ee" : pick.hex,
                }}
              />{" "}
              {pick.label}
            </div>
            <div className="num mt-1 text-[15px] font-semibold">
              {showUsd(pick.v)}
            </div>
            <div className="num text-white/70">
              {total ? ((pick.v / total) * 100).toFixed(1) : 0}% of the total ·{" "}
              {((pick.v / valueUsd) * 100).toFixed(2)}% of value
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/* --- Cost map ------------------------------------------------------------------------- */

export function CostMap({
  items,
  selected,
  onPick,
}: {
  items: { row: PortfolioRow; c: Record<CostCategory, number> }[];
  selected: string;
  onPick: (id: string) => void;
}) {
  const [ref, w] = useWidth(320);
  const [on, setOn] = useState<string | null>(null);
  const H = 290;
  const pad = { l: 58, r: 18, t: 18, b: 38 };
  const pts = items.map(({ row, c }) => ({
    row,
    share: (sumCosts(c) / row.valueUsd) * 100,
    perKg: sumCosts(c) / row.grossKg,
  }));
  // Log on both axes: an air shipment can cost forty times a sea one per kilo.
  const x = scaleLog()
    .domain([
      Math.min(...pts.map((p) => p.share)) * 0.7,
      Math.max(...pts.map((p) => p.share)) * 1.4,
    ])
    .range([pad.l, w - pad.r]);
  const y = scaleLog()
    .domain([
      Math.min(...pts.map((p) => p.perKg)) * 0.7,
      Math.max(...pts.map((p) => p.perKg)) * 1.5,
    ])
    .range([H - pad.b, pad.t]);
  const logTicks = (sc: typeof x, n: number) =>
    sc.ticks(n).filter((t) => /^(1|2|5)/.test(String(t).replace(/^0\.0*/, "")));
  const r = scaleSqrt()
    .domain([0, Math.max(...items.map((i) => i.row.grossKg))])
    .range([4, 18]);
  const med = (xs: number[]) =>
    [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const mx = med(pts.map((p) => p.share));
  const my = med(pts.map((p) => p.perKg));
  const hov = pts.find((p) => p.row.id === on);

  return (
    <section
      className="glass min-w-0 rounded-[8px] px-6 pt-5 pb-4"
      aria-label="Cost map"
    >
      <h2 className="text-[17px] font-semibold text-ink">
        Which shipments are expensive to move
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        Each circle is a shipment, sized by weight. Lines mark the book’s
        medians; click a live shipment to read its build-up.
      </p>
      <div
        ref={ref}
        className="relative mt-3"
        onPointerLeave={() => setOn(null)}
      >
        <svg
          width={w}
          height={H}
          role="img"
          aria-label={`${pts.length} shipments by logistics cost as a share of value and per kilo.`}
        >
          <rect
            x={x(mx)}
            y={pad.t}
            width={w - pad.r - x(mx)}
            height={y(my) - pad.t}
            fill="#B8690B"
            fillOpacity={0.07}
          />
          <rect
            x={pad.l}
            y={y(my)}
            width={x(mx) - pad.l}
            height={H - pad.b - y(my)}
            fill="#1E8A63"
            fillOpacity={0.07}
          />
          <text
            x={w - pad.r - 6}
            y={pad.t + 14}
            textAnchor="end"
            fontSize={11}
            fontWeight={600}
            fill="#9a6206"
          >
            Costly on both
          </text>
          <text
            x={pad.l + 6}
            y={H - pad.b - 6}
            fontSize={11}
            fontWeight={600}
            fill="#1f7a47"
          >
            Lean
          </text>
          {logTicks(y, 5).map((t) => (
            <g key={t}>
              <line
                x1={pad.l}
                x2={w - pad.r}
                y1={y(t)}
                y2={y(t)}
                stroke="rgb(28 35 33 / 0.07)"
              />
              <text
                x={pad.l - 8}
                y={y(t) + 4}
                textAnchor="end"
                fontSize={10.5}
                fill="#4b5450"
                className="num"
              >
                {showUsd(t, "INR")}
              </text>
            </g>
          ))}
          {logTicks(x, 6).map((t) => (
            <text
              key={t}
              x={x(t)}
              y={H - pad.b + 16}
              textAnchor="middle"
              fontSize={10.5}
              fill="#4b5450"
              className="num"
            >
              {t < 1 ? t.toFixed(1) : t}%
            </text>
          ))}
          <text
            x={w - pad.r}
            y={H - 4}
            textAnchor="end"
            fontSize={10.5}
            fill="#5a635e"
          >
            Cost as a share of cargo value (log) →
          </text>
          <text x={pad.l} y={10} fontSize={10.5} fill="#5a635e">
            ↑ Cost per kilo (log)
          </text>
          <line
            x1={x(mx)}
            x2={x(mx)}
            y1={pad.t}
            y2={H - pad.b}
            stroke="#1c2321"
            strokeOpacity={0.3}
            strokeDasharray="3 3"
          />
          <line
            x1={pad.l}
            x2={w - pad.r}
            y1={y(my)}
            y2={y(my)}
            stroke="#1c2321"
            strokeOpacity={0.3}
            strokeDasharray="3 3"
          />
          {pts.map((p, i) => {
            const sel = p.row.id === selected;
            return (
              <motion.circle
                key={p.row.id}
                initial={{ r: 0 }}
                animate={{ r: r(p.row.grossKg) + (on === p.row.id ? 2 : 0) }}
                transition={{
                  delay: i * 0.02,
                  type: "spring",
                  stiffness: 260,
                  damping: 22,
                }}
                cx={x(p.share)}
                cy={y(p.perKg)}
                fill={sel ? "#2747B8" : p.row.live ? "#1c2321" : "#fff"}
                fillOpacity={sel ? 0.9 : p.row.live ? 0.75 : 0.9}
                stroke={sel ? "#2747B8" : "#1c2321"}
                strokeOpacity={0.6}
                strokeWidth={sel ? 3 : 1.25}
                style={{ cursor: p.row.live ? "pointer" : "default" }}
                onPointerEnter={() => setOn(p.row.id)}
                onClick={() => p.row.live && onPick(p.row.id)}
              />
            );
          })}
        </svg>
        {hov && (
          <div
            className="pointer-events-none absolute z-10 w-[220px] rounded-[6px] bg-[var(--graphite)] px-3 py-2 text-[12px] text-white shadow-[0_14px_30px_-12px_rgb(0_0_0/0.6)]"
            style={{
              left: Math.min(w - 228, x(hov.share) + 14),
              top: Math.max(0, y(hov.perKg) - 40),
            }}
          >
            <div className="truncate font-semibold">
              {hov.row.origin} → {hov.row.destination}
            </div>
            <div className="num mt-0.5 text-white/75">{hov.row.id}</div>
            <div className="num mt-1 grid grid-cols-2 gap-x-2 text-white/85">
              <span>Share of value</span>
              <span className="text-right">{hov.share.toFixed(2)}%</span>
              <span>Per kilo</span>
              <span className="text-right">{showUsd(hov.perKg, "INR", 1)}</span>
              <span>Weight</span>
              <span className="text-right">
                {(hov.row.grossKg / 1000).toFixed(1)} t
              </span>
            </div>
            {hov.row.live && (
              <div className="mt-1 text-white/60">
                Click to read its build-up
              </div>
            )}
          </div>
        )}
        <div className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2747B8]" /> Selected
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#1c2321]/75" /> Live
            shipment
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#1c2321]/60 bg-white" />{" "}
            Watch list
          </span>
        </div>
      </div>
    </section>
  );
}

export { sumCosts };
