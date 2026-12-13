/**
 * The risk horizon: every shipment's next 14 days on one instrument.
 *
 * Top: how many shipments sit on plan, on watch and at risk each day (or, measured as
 * cost, the demurrage each band is likely to run up), stacked. Below: one row per lane,
 * one cell per day, coloured by the same lamps. One day cursor runs through both; drag
 * it, click a day, use the arrow keys or press play, and the list beside the board
 * re-ranks for that day. Replaces the 3D bar board, which hid rows behind rows.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";

import type { BoardRow } from "@/lib/command";
import { hourToDate } from "@/lib/format";
import { showUsdCompact } from "@/lib/money";

export type HorizonMetric = "risk" | "cost";

const DAYS = 14;
const GREEN = "#2FA866";
const AMBER = "#E7A51C";
const RED = "#D63A2F";
const SERIES = "#6A8BF5";
const LABEL_W = 176;
const RIGHT_W = 58;
const TOP_H = 150;
const AXIS_H = 26;
const ROW_H = 26;

/** What one cell holds under the chosen measure. */
export function cellValue(r: BoardRow, day: number, metric: HorizonMetric) {
  const risk = r.outlook[day] ?? r.risk;
  return metric === "risk" ? risk : (r.exposureUsd * risk) / 100;
}

export const band = (risk: number) =>
  risk >= 66 ? "risk" : risk >= 40 ? "watch" : "plan";

const riskColor = scaleLinear<string>()
  .domain([0, 39, 40, 65, 66, 100])
  .range(["#1d5f3e", GREEN, "#a9851f", AMBER, "#b8432f", "#ff5a47"])
  .clamp(true);

export function RiskHorizon({
  rows,
  metric,
  day,
  onDay,
  selected,
  onSelect,
  nowH,
}: {
  rows: BoardRow[];
  metric: HorizonMetric;
  day: number;
  onDay: (d: number) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  nowH: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(900);
  const [hover, setHover] = useState<{ id: string; d: number } | null>(null);
  const [drag, setDrag] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setW(Math.max(520, e.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = w - LABEL_W - RIGHT_W;
  const colW = plotW / DAYS;
  const cx = (d: number) => LABEL_W + (d + 0.5) * colW;
  const sorted = useMemo(
    () =>
      [...rows].sort(
        (a, b) => cellValue(b, day, metric) - cellValue(a, day, metric),
      ),
    [rows, day, metric],
  );
  const costMax = useMemo(
    () =>
      Math.max(
        1,
        ...rows.flatMap((r) =>
          r.outlook.map((_, d) => cellValue(r, d, "cost")),
        ),
      ),
    [rows],
  );

  // Stacked bands per day: counts (risk) or likely demurrage (cost).
  const stack = useMemo(
    () =>
      Array.from({ length: DAYS }, (_, d) => {
        const acc = { plan: 0, watch: 0, risk: 0 };
        for (const r of rows)
          acc[band(r.outlook[d] ?? r.risk)] +=
            metric === "risk" ? 1 : cellValue(r, d, "cost");
        return acc;
      }),
    [rows, metric],
  );
  const topMax = Math.max(1, ...stack.map((s) => s.plan + s.watch + s.risk));
  const y = scaleLinear()
    .domain([0, topMax])
    .range([TOP_H - 8, 14])
    .nice(4);
  const yTicks = y.ticks(4);
  const layers: {
    key: "risk" | "watch" | "plan";
    color: string;
    label: string;
    lo: (s: (typeof stack)[number]) => number;
    hi: (s: (typeof stack)[number]) => number;
  }[] = [
    {
      key: "plan",
      color: GREEN,
      label: "On plan",
      lo: () => 0,
      hi: (s) => s.plan,
    },
    {
      key: "watch",
      color: AMBER,
      label: "Watch",
      lo: (s) => s.plan,
      hi: (s) => s.plan + s.watch,
    },
    {
      key: "risk",
      color: RED,
      label: "At risk",
      lo: (s) => s.plan + s.watch,
      hi: (s) => s.plan + s.watch + s.risk,
    },
  ];
  const pts = stack.map((s, d) => ({ s, d }));
  const shape = (l: (typeof layers)[number]) =>
    area<(typeof pts)[number]>()
      .x((p) => cx(p.d))
      .y0((p) => y(l.lo(p.s)))
      .y1((p) => y(l.hi(p.s)))
      .curve(curveMonotoneX)(pts) ?? "";
  const ridge =
    line<(typeof pts)[number]>()
      .x((p) => cx(p.d))
      .y((p) => y(p.s.plan + p.s.watch + p.s.risk))
      .curve(curveMonotoneX)(pts) ?? "";

  const matrixTop = TOP_H + AXIS_H;
  const height = matrixTop + Math.max(1, sorted.length) * ROW_H + 10;
  const dayAt = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(DAYS - 1, Math.floor((clientX - rect.left - LABEL_W) / colW)),
    );
  };
  const dateOf = (d: number) =>
    hourToDate(nowH + d * 24).toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
    });
  const fmt = (v: number) =>
    metric === "risk" ? `${Math.round(v)}%` : `${showUsdCompact(v)}`;
  const cellFill = (v: number) =>
    metric === "risk"
      ? riskColor(v)
      : `color-mix(in oklab, ${SERIES} ${Math.round(12 + (v / costMax) * 78)}%, #101513)`;
  const tip = hover ? sorted.find((r) => r.id === hover.id) : null;
  const tipIdx = tip ? sorted.indexOf(tip) : -1;
  const today = stack[day];

  return (
    <div
      ref={box}
      tabIndex={0}
      role="group"
      aria-label={`Risk horizon. Day ${day} of ${DAYS - 1}. Use the arrow keys to move the day cursor.`}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onDay(Math.min(DAYS - 1, day + 1));
        else if (e.key === "ArrowLeft") onDay(Math.max(0, day - 1));
        else if (e.key === "Escape") onSelect(null);
        else return;
        e.preventDefault();
      }}
      onPointerMove={(e) => drag && onDay(dayAt(e.clientX))}
      onPointerUp={() => setDrag(false)}
      onPointerLeave={() => {
        setDrag(false);
        setHover(null);
      }}
      className="relative outline-none select-none focus-visible:ring-2 focus-visible:ring-[#6A8BF5]/70 focus-visible:ring-inset"
      style={{ height }}
    >
      <svg width={w} height={height} className="absolute inset-0" aria-hidden>
        <defs>
          {layers.map((l) => (
            <linearGradient
              key={l.key}
              id={`hz-${l.key}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={l.color} stopOpacity={0.85} />
              <stop offset="100%" stopColor={l.color} stopOpacity={0.35} />
            </linearGradient>
          ))}
          <pattern
            id="hz-grain"
            width="4"
            height="4"
            patternUnits="userSpaceOnUse"
          >
            <rect width="4" height="4" fill="transparent" />
            <circle cx="1" cy="1" r="0.5" fill="#fff" fillOpacity={0.05} />
          </pattern>
        </defs>

        {/* Stacked bands */}
        {yTicks.map((t) => (
          <g key={t}>
            <line
              x1={LABEL_W}
              x2={LABEL_W + plotW}
              y1={y(t)}
              y2={y(t)}
              stroke="#fff"
              strokeOpacity={t === 0 ? 0.22 : 0.07}
            />
            <text
              x={LABEL_W - 10}
              y={y(t) + 4}
              textAnchor="end"
              fontSize={11}
              fill="#9aa69f"
              className="num"
            >
              {metric === "risk" ? t : showUsdCompact(t)}
            </text>
          </g>
        ))}
        <text x={16} y={22} fontSize={12} fontWeight={600} fill="#e7ece9">
          {metric === "risk"
            ? "Shipments by state"
            : "Likely demurrage per day"}
        </text>
        <text x={16} y={38} fontSize={11} fill="#9aa69f">
          {metric === "risk"
            ? "stacked, all lanes in view"
            : "exposure × chance of delay"}
        </text>
        {layers.map((l) => (
          <motion.path
            key={`${l.key}-${metric}`}
            d={shape(l)}
            fill={`url(#hz-${l.key})`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
          />
        ))}
        <path
          d={ridge}
          fill="none"
          stroke="#f3f4ee"
          strokeOpacity={0.7}
          strokeWidth={1.5}
        />
        <rect
          x={LABEL_W}
          y={0}
          width={plotW}
          height={TOP_H}
          fill="url(#hz-grain)"
        />

        {/* Day axis */}
        {Array.from({ length: DAYS }, (_, d) => (
          <text
            key={d}
            x={cx(d)}
            y={TOP_H + 17}
            textAnchor="middle"
            fontSize={11}
            fill={d === day ? "#f3f4ee" : "#8c9792"}
            fontWeight={d === day ? 700 : 400}
            className="num"
          >
            {d === 0 ? "Today" : `+${d}d`}
          </text>
        ))}

        {/* Matrix */}
        {sorted.map((r, i) => {
          const top = matrixTop + i * ROW_H;
          const isSel = selected === r.id;
          const now = cellValue(r, day, metric);
          const then = cellValue(r, 0, metric);
          const delta = now - then;
          return (
            <g
              key={r.id}
              style={{
                transition: "transform 420ms cubic-bezier(0.16,1,0.3,1)",
              }}
              transform={`translate(0 ${top})`}
            >
              {isSel && (
                <rect
                  x={4}
                  y={1}
                  width={w - 8}
                  height={ROW_H - 2}
                  rx={5}
                  fill="#6A8BF5"
                  fillOpacity={0.14}
                  stroke="#6A8BF5"
                  strokeOpacity={0.7}
                />
              )}
              {r.flagship && (
                <circle cx={12} cy={ROW_H / 2} r={3.5} fill="#6A8BF5" />
              )}
              <text
                x={22}
                y={ROW_H / 2 + 4}
                fontSize={12}
                fill={isSel ? "#fff" : "#d8dfdb"}
                fontWeight={isSel || r.flagship ? 600 : 450}
              >
                {r.lane.length > 22 ? `${r.lane.slice(0, 21)}…` : r.lane}
              </text>
              {r.outlook.map((_, d) => {
                const v = cellValue(r, d, metric);
                const hov = hover?.id === r.id && hover.d === d;
                return (
                  <rect
                    key={d}
                    x={LABEL_W + d * colW + 1.5}
                    y={3}
                    width={colW - 3}
                    height={ROW_H - 6}
                    rx={3}
                    fill={cellFill(v)}
                    fillOpacity={d === day || hov ? 1 : 0.78}
                    stroke={hov ? "#fff" : "none"}
                    strokeWidth={1.5}
                  />
                );
              })}
              {colW > 46 && (
                <text
                  x={cx(day)}
                  y={ROW_H / 2 + 4}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  fill="#0d1110"
                  className="num"
                  pointerEvents="none"
                >
                  {fmt(now)}
                </text>
              )}
              <text
                x={w - 10}
                y={ROW_H / 2 + 4}
                textAnchor="end"
                fontSize={11}
                fontWeight={600}
                className="num"
                fill={
                  Math.abs(delta) < (metric === "risk" ? 2 : costMax * 0.02)
                    ? "#8c9792"
                    : delta > 0
                      ? "#ff8a7a"
                      : "#5fd598"
                }
              >
                {day === 0
                  ? ""
                  : `${delta > 0 ? "+" : "−"}${metric === "risk" ? Math.abs(Math.round(delta)) : showUsdCompact(Math.abs(delta))}`}
              </text>
            </g>
          );
        })}

        {/* Day cursor through both views */}
        <motion.g
          animate={{ x: cx(day) }}
          initial={false}
          transition={{ type: "spring", stiffness: 420, damping: 38 }}
        >
          <rect
            x={-colW / 2}
            y={8}
            width={colW}
            height={height - 12}
            rx={6}
            fill="#fff"
            fillOpacity={0.04}
            stroke="#fff"
            strokeOpacity={0.28}
          />
          {today && (
            <circle
              cx={0}
              cy={y(today.plan + today.watch + today.risk)}
              r={4.5}
              fill="#f3f4ee"
              stroke="#101513"
              strokeWidth={2}
            />
          )}
          <rect
            x={-5}
            y={TOP_H + 2}
            width={10}
            height={4}
            rx={2}
            fill="#f3f4ee"
          />
        </motion.g>
      </svg>

      {/* Hit targets: day columns (drag the cursor) and cells (pick a lane) */}
      <div
        className="absolute"
        style={{ left: LABEL_W, top: 0, width: plotW, height: TOP_H + AXIS_H }}
        onPointerDown={(e) => {
          setDrag(true);
          onDay(dayAt(e.clientX));
        }}
      />
      <ol className="absolute inset-x-0" style={{ top: matrixTop }}>
        {sorted.map((r, i) => (
          <li
            key={r.id}
            className="absolute inset-x-0"
            style={{
              top: i * ROW_H,
              height: ROW_H,
              transition: "top 420ms cubic-bezier(0.16,1,0.3,1)",
            }}
          >
            <button
              className="absolute inset-y-0 left-0 cursor-pointer rounded-[5px] focus-visible:outline-2 focus-visible:outline-[#6A8BF5]"
              style={{ width: LABEL_W }}
              onClick={() => onSelect(selected === r.id ? null : r.id)}
              aria-pressed={selected === r.id}
              aria-label={`${r.lane}: ${fmt(cellValue(r, day, metric))} on ${dateOf(day)}`}
            />
            <div
              className="absolute inset-y-0 cursor-crosshair"
              style={{ left: LABEL_W, width: plotW }}
              onPointerMove={(e) => setHover({ id: r.id, d: dayAt(e.clientX) })}
              onClick={(e) => {
                onDay(dayAt(e.clientX));
                onSelect(r.id);
              }}
            />
          </li>
        ))}
      </ol>

      {tip && hover && (
        <div
          className="pointer-events-none absolute z-10 w-[220px] rounded-[7px] bg-[#f3f4ee] px-3 py-2.5 text-[12px] text-[#1c2321] shadow-[0_18px_40px_-12px_rgb(0_0_0/0.85)]"
          style={{
            left: Math.min(w - 230, Math.max(8, cx(hover.d) - 110)),
            top:
              matrixTop +
              tipIdx * ROW_H +
              (tipIdx > sorted.length - 5 ? -92 : ROW_H + 6),
          }}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate font-semibold">{tip.lane}</span>
            <span className="num shrink-0 text-[#4b5450]">
              {dateOf(hover.d)}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 text-[11.5px]">
            <span className="text-[#4b5450]">Delay risk</span>
            <span className="num text-right font-semibold">
              {tip.outlook[hover.d]}%
            </span>
            <span className="text-[#4b5450]">Likely cost</span>
            <span className="num text-right font-semibold">
              {showUsdCompact(cellValue(tip, hover.d, "cost"))}/d
            </span>
            <span className="text-[#4b5450]">State</span>
            <span
              className={clsx(
                "text-right font-semibold",
                band(tip.outlook[hover.d]) === "risk"
                  ? "text-[#b3261e]"
                  : band(tip.outlook[hover.d]) === "watch"
                    ? "text-[#9a6206]"
                    : "text-[#1f7a47]",
              )}
            >
              {
                { risk: "At risk", watch: "Watch", plan: "On plan" }[
                  band(tip.outlook[hover.d])
                ]
              }
            </span>
          </div>
          <div className="num mt-1.5 text-[10.5px] text-[#5a635e]">
            {tip.id}
          </div>
        </div>
      )}
    </div>
  );
}

/** Day readout plus play control, for the board header. */
export function HorizonClock({
  day,
  onDay,
  nowH,
  playing,
  onPlay,
}: {
  day: number;
  onDay: (d: number) => void;
  nowH: number;
  playing: boolean;
  onPlay: (p: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => {
          if (!playing && day === DAYS - 1) onDay(0);
          onPlay(!playing);
        }}
        aria-label={playing ? "Pause the day cursor" : "Play the next 14 days"}
        className="grid h-8 w-8 place-items-center rounded-[5px] bg-white/[0.08] text-[#e7ece9] hover:bg-white/[0.14]"
      >
        {playing ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <rect
              x="2"
              y="1.5"
              width="3"
              height="9"
              rx="0.8"
              fill="currentColor"
            />
            <rect
              x="7"
              y="1.5"
              width="3"
              height="9"
              rx="0.8"
              fill="currentColor"
            />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <path
              d="M3 1.8v8.4c0 .5.5.8.9.5l6.4-4.2a.6.6 0 0 0 0-1L3.9 1.3c-.4-.3-.9 0-.9.5Z"
              fill="currentColor"
            />
          </svg>
        )}
      </button>
      <div className="min-w-[118px] rounded-[5px] bg-white/[0.06] px-2.5 py-1 leading-tight">
        <div className="num text-[12.5px] font-semibold text-white">
          {day === 0 ? "Today" : `Day +${day}`}
        </div>
        <div className="num text-[10.5px] text-[#9aa69f]">
          {hourToDate(nowH + day * 24).toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
          })}
        </div>
      </div>
    </div>
  );
}

export const HORIZON_DAYS = DAYS;
