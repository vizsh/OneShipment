/**
 * Partners → Transporters / Customs brokers / Forwarders / Shipping lines / Barge /
 * Warehouses: the demo provider network, filtered and ranked by matching.ts.
 *
 * Filters come from the From/To fields (resolved through the gazetteer), the capability
 * chips and the quantity. Selections build one request, reviewed and approved as a gate.
 */
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Check,
  Clock,
  MapPin,
  Send,
  ShieldCheck,
  Star,
  Truck,
  UserRound,
  XCircle,
} from "lucide-react";
import clsx from "clsx";

import { FIELDS, NEEDS, queryFor } from "@/autopilot/directory";
import {
  capacityLine,
  coverCapacity,
  match,
  type Match,
} from "@/autopilot/matching";
import { useAutopilotTarget } from "@/autopilot/registry";
import { useAutopilot, type OutboundRequest } from "@/autopilot/store";
import { T } from "@/autopilot/targets";
import type { OnCarriageMode, ProviderCategory } from "@/autopilot/types";
import { Segmented } from "@/components/dash/kit";
import {
  CAPABILITY_LABEL,
  CATEGORY_LABEL,
  PROVIDERS,
  providerCurrency,
  type Capability,
  type Provider,
} from "@/data/providers";
import { showUsd } from "@/lib/money";
import { ProviderField } from "@/components/partners/ProviderField";
import { primaryBtn, TargetButton, TargetInput } from "./fields";
import { SailingsCard } from "./SailingsCard";

export function ProviderDirectory({
  category,
}: {
  category: ProviderCategory;
}) {
  const ws = useAutopilot((s) => s.ws);
  const setWs = useAutopilot((s) => s.setWs);
  const outbound = useAutopilot((s) => s.outbound);
  const intent = useAutopilot((s) => s.brief.intent);
  const { from, to, needs, quantity } = ws;
  const matches = useMemo(
    () => match(queryFor(category, { from, to, needs, quantity })),
    [category, from, to, needs, quantity],
  );
  const total = PROVIDERS.filter((p) => p.category === category).length;
  const fields = FIELDS[category];
  const trucks = category === "transporter" ? Number(ws.quantity) || 0 : 0;
  const picked = matches.filter((m) => ws.picks.includes(m.provider.id));
  const cover = trucks ? coverCapacity(picked, trucks) : null;
  const allocation = new Map(
    cover?.allocations.map((a) => [a.provider.id, a.units]),
  );
  const [focus, setFocus] = useState<string | null>(null);
  const toggle = (id: string) =>
    setWs((w) => ({
      picks: w.picks.includes(id)
        ? w.picks.filter((x) => x !== id)
        : [...w.picks, id],
    }));
  const avg = (f: (p: Provider) => number) =>
    matches.length
      ? matches.reduce((a, m) => a + f(m.provider), 0) / matches.length
      : 0;
  const lastStatus = new Map<string, OutboundRequest>();
  outbound.forEach((o) => lastStatus.set(o.providerId, o));

  const toggleNeed = (c: Capability) =>
    setWs((w) => ({
      needs: w.needs.includes(c)
        ? w.needs.filter((x) => x !== c)
        : [...w.needs, c],
    }));
  const needRef = useAutopilotTarget<HTMLDivElement>(T.partners.need, {
    select: (v) =>
      NEEDS[category].includes(v as Capability) &&
      !ws.needs.includes(v as Capability) &&
      toggleNeed(v as Capability),
  });
  const modeRef = useAutopilotTarget<HTMLDivElement>(
    intent?.onCarriage ? T.partners.onCarriageMode : null,
    {
      select: (v) =>
        (v === "inland_waterway_seine" || v === "road" || v === "rail") &&
        setWs({ onCarriage: v }),
    },
  );

  return (
    <div>
      <div className="glass rounded-[8px] p-4">
        <div className="flex flex-wrap items-end gap-3">
          {fields.from && (
            <TargetInput
              target={T.partners.from}
              label={fields.from}
              value={ws.from}
              onChange={(v) => setWs({ from: v })}
              placeholder="City or port"
              className="w-[220px] max-sm:w-full"
            />
          )}
          {fields.to && (
            <TargetInput
              target={T.partners.to}
              label={fields.to}
              value={ws.to}
              onChange={(v) => setWs({ to: v })}
              placeholder={
                category === "warehouse" ? "Paris region" : "City or port"
              }
              className="w-[220px] max-sm:w-full"
            />
          )}
          {fields.qty && (
            <TargetInput
              target={T.partners.quantity}
              label={fields.qty}
              value={ws.quantity}
              onChange={(v) => setWs({ quantity: v.replace(/[^\d.,]/g, "") })}
              inputMode="numeric"
              className="w-[140px]"
              mono
            />
          )}
          {intent?.onCarriage && (
            <div ref={modeRef}>
              <span className="eyebrow mb-1 block text-[10px] text-subtle">
                On-carriage to {intent.destination?.name}
              </span>
              <Segmented<OnCarriageMode>
                id="oncarriage"
                label="On-carriage mode"
                value={ws.onCarriage}
                onChange={(v) => setWs({ onCarriage: v })}
                options={intent.onCarriage.options.map((o) => ({
                  value: o,
                  label:
                    o === "inland_waterway_seine"
                      ? "Barge (Seine)"
                      : o === "road"
                        ? "Road"
                        : "Rail",
                }))}
              />
            </div>
          )}
        </div>
        <div
          ref={needRef}
          className="mt-3 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Required capabilities"
        >
          <span className="eyebrow mr-1 text-[10px] text-subtle">
            Must have
          </span>
          {NEEDS[category].map((c) => {
            const on = ws.needs.includes(c);
            return (
              <button
                key={c}
                aria-pressed={on}
                onClick={() => toggleNeed(c)}
                className={clsx(
                  "h-7 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors",
                  on
                    ? "bg-cobalt text-white"
                    : "text-muted shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:text-ink",
                )}
              >
                {on && <Check size={11} className="mr-1 inline" />}
                {CAPABILITY_LABEL[c]}
              </button>
            );
          })}
        </div>
      </div>

      {(category === "forwarder" || category === "shipping_line") && (
        <SailingsCard />
      )}

      <div className="mt-3 flex items-baseline justify-between">
        <h2 className="text-[14px] font-semibold text-ink">
          {matches.length} of {total} {CATEGORY_LABEL[category].toLowerCase()}{" "}
          match
        </h2>
        <span className="text-[11px] text-subtle">
          Ranked by on-time, rating, response time and fit · fictional
          companies, demo data
        </span>
      </div>

      {matches.length > 1 && (
        <section
          className="glass mt-3 grid grid-cols-[minmax(0,1fr)_220px] gap-5 rounded-[8px] p-4 max-lg:grid-cols-1"
          aria-label="Provider field"
        >
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-ink">
              Who replies fast and delivers on time
            </h3>
            <p className="mt-0.5 mb-2 text-[12px] text-muted">
              Each circle is a provider, sized by rating. Click one to add it to
              the request.
            </p>
            <ProviderField
              matches={matches}
              picks={ws.picks}
              focus={focus}
              onFocus={setFocus}
              onToggle={toggle}
            />
          </div>
          <dl className="grid content-start gap-px overflow-hidden rounded-[6px] bg-[var(--color-hairline)] text-[12px] max-lg:grid-cols-4 max-sm:grid-cols-2">
            {[
              ["Matching", `${matches.length} of ${total}`],
              ["Average on time", `${avg((p) => p.onTimePct).toFixed(1)}%`],
              [
                "Median first reply",
                (() => {
                  const r = matches
                    .map((m) => m.provider.responseHrs)
                    .sort((a, b) => a - b)[Math.floor(matches.length / 2)];
                  return r < 1 ? `${Math.round(r * 60)} min` : `${r} h`;
                })(),
              ],
              ["Average rating", `${avg((p) => p.rating).toFixed(2)}`],
              ["Selected", `${ws.picks.length}`],
            ].map(([k, v]) => (
              <div key={k} className="bg-[var(--plate)] px-3 py-2">
                <dt className="text-subtle">{k}</dt>
                <dd className="num text-[16px] font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className="mt-3 grid grid-cols-3 gap-3 max-[1320px]:grid-cols-2 max-sm:grid-cols-1">
        {matches.map((m) => (
          <ProviderCard
            key={m.provider.id}
            m={m}
            picked={ws.picks.includes(m.provider.id)}
            units={allocation.get(m.provider.id)}
            request={lastStatus.get(m.provider.id)}
            focused={focus === m.provider.id}
            onHover={(on) => setFocus(on ? m.provider.id : null)}
            onToggle={() => toggle(m.provider.id)}
          />
        ))}
        {!matches.length && (
          <p className="col-span-full py-8 text-center text-[12.5px] text-muted">
            No provider meets every filter. Remove a capability or widen the
            route.
          </p>
        )}
      </div>

      <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--hud-glass-strong)] px-4 py-3 shadow-[0_12px_32px_-12px_rgb(15_23_42/0.35),inset_0_0_0_1px_var(--hud-ring)] backdrop-blur-xl">
        <span className="text-[12.5px] font-semibold text-ink">
          {ws.picks.length} selected
        </span>
        {cover && (
          <span
            className={clsx(
              "num text-[12px] font-semibold",
              cover.covered >= cover.needed ? "text-emerald" : "text-amber",
            )}
          >
            {capacityLine(cover)}
            {cover.allocations.length > 1 &&
              ` (${cover.allocations.map((a) => a.units).join(" + ")})`}
          </span>
        )}
        <span className="ml-auto text-[11px] text-subtle">
          Nothing is sent until you approve the request.
        </span>
        <TargetButton
          target={T.partners.review}
          onPress={() => setWs({ reviewOpen: true })}
          disabled={!ws.picks.length}
          className={primaryBtn}
        >
          <Send size={14} /> Review request
        </TargetButton>
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<
  OutboundRequest["status"],
  { label: string; cls: string }
> = {
  sent: { label: "Sent", cls: "bg-cobalt/12 text-cobalt" },
  accepted: { label: "Accepted", cls: "bg-emerald/12 text-emerald" },
  quoted: { label: "Quoted", cls: "bg-emerald/12 text-emerald" },
  declined: { label: "Declined", cls: "bg-crimson/12 text-crimson" },
};

function ProviderCard({
  m,
  picked,
  units,
  request,
  focused,
  onHover,
  onToggle,
}: {
  m: Match;
  picked: boolean;
  units?: number;
  request?: OutboundRequest;
  focused?: boolean;
  onHover?: (on: boolean) => void;
  onToggle: () => void;
}) {
  const p: Provider = m.provider;
  const ref = useAutopilotTarget<HTMLButtonElement>(T.partners.select(p.id), {
    click: () => !picked && onToggle(),
  });
  const st = request && STATUS_STYLE[request.status];
  const Kind =
    p.kind === "driver"
      ? UserRound
      : p.category === "transporter"
        ? Truck
        : MapPin;
  return (
    <motion.article
      layout
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
      className="relative flex flex-col rounded-[8px] bg-paper p-4 transition-[box-shadow,transform] duration-200"
      style={{
        boxShadow: picked
          ? "inset 0 0 0 1.5px var(--color-cobalt), 0 10px 24px -16px rgb(39 71 184 / 0.6)"
          : focused
            ? "inset 0 0 0 1px rgb(28 35 33 / 0.35), 0 12px 26px -18px rgb(28 35 33 / 0.6)"
            : "inset 0 0 0 1px var(--hud-ring)",
        transform: focused ? "translateY(-2px)" : undefined,
      }}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[5px] bg-[var(--enamel-deep)] text-muted">
          <Kind size={16} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <h3 className="truncate text-[13.5px] font-semibold text-ink">
            {p.name}
          </h3>
          <div className="mt-0.5 truncate text-[11px] text-muted">
            {p.kind === "driver"
              ? `Owner-driver · ${p.vehicleNo}`
              : p.kind === "fleet"
                ? `Fleet · ${p.capacity} trucks`
                : CATEGORY_LABEL[p.category].replace(/s$/, "")}{" "}
            · {p.city}, {p.country}
          </div>
        </div>
        <span
          className="num rounded-[3px] bg-[var(--enamel-deep)] px-1.5 py-0.5 text-[11px] font-semibold text-ink"
          title="Match score"
        >
          {Math.round(m.score)}
        </span>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between text-[11px]">
          <span className="text-muted">On time, 90 days</span>
          <span className="num font-semibold text-ink">{p.onTimePct}%</span>
        </div>
        <div className="relative mt-1 h-1.5 rounded-full bg-[var(--enamel-deep)]">
          <motion.div
            className="h-full rounded-full"
            style={{
              background:
                p.onTimePct >= 95
                  ? "#1E8A63"
                  : p.onTimePct >= 90
                    ? "#2747B8"
                    : "#B8690B",
            }}
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(4, (p.onTimePct - 80) * 5)}%` }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          />
          <span
            className="absolute top-[-2px] h-[10px] w-px bg-[var(--graphite)]"
            style={{ left: "75%" }}
            title="95% mark"
          />
        </div>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
        <Stat
          icon={<Clock size={12} />}
          value={
            p.responseHrs < 1
              ? `${Math.round(p.responseHrs * 60)}m`
              : `${p.responseHrs}h`
          }
          label="reply"
        />
        <Stat
          icon={<Star size={12} />}
          value={p.rating.toFixed(1)}
          label="rating"
        />
      </div>

      <ul
        className="mt-3 flex flex-wrap gap-1"
        aria-label="Verified credentials (demo registry)"
      >
        {credentialsOf(p).map((c) => (
          <li
            key={c}
            className="inline-flex h-5 items-center gap-1 rounded-[3px] bg-[color-mix(in_oklab,var(--lamp-green)_14%,transparent)] px-1.5 text-[10.5px] font-semibold text-[var(--color-emerald)]"
            title={`${c} checked against the demo registry`}
          >
            <ShieldCheck size={11} /> {c}
          </li>
        ))}
      </ul>
      <p className="mt-2.5 line-clamp-2 text-[11.5px] text-muted">{m.why}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {p.capabilities.slice(0, 4).map((c) => (
          <span
            key={c}
            className="rounded-[3px] bg-[var(--enamel-deep)] px-1.5 py-px text-[10px] font-medium text-muted"
          >
            {CAPABILITY_LABEL[c]}
          </span>
        ))}
      </div>

      <div className="mt-auto flex items-center gap-2 pt-3">
        <span className="num text-[11px] text-subtle">
          {showUsd(p.price.low, providerCurrency(p))}–
          {showUsd(p.price.high, providerCurrency(p))} / {p.price.per} · demo
        </span>
        {st && (
          <span
            className={clsx(
              "ml-auto inline-flex h-6 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold",
              st.cls,
            )}
            title={request.simulated ? "Simulated partner response" : undefined}
          >
            {request.status === "declined" ? (
              <XCircle size={11} />
            ) : request.status === "sent" ? (
              <Send size={11} />
            ) : (
              <Check size={11} />
            )}
            {st.label}
          </span>
        )}
        <button
          ref={ref}
          onClick={onToggle}
          aria-pressed={picked}
          className={clsx(
            "inline-flex h-8 items-center gap-1 rounded-[5px] px-2.5 text-[11.5px] font-semibold transition-colors",
            !st && "ml-auto",
            picked
              ? "bg-cobalt text-white"
              : "text-ink shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:bg-white/60",
          )}
        >
          {picked ? <Check size={12} /> : null}
          {picked ? (units ? `Selected · ${units}` : "Selected") : "Select"}
        </button>
      </div>
    </motion.article>
  );
}

function Stat({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
}) {
  return (
    <div className="rounded-lg bg-slate-900/[0.035] px-2 py-1.5">
      <div className="num flex items-center gap-1 font-semibold text-ink">
        <span className="text-subtle">{icon}</span>
        {value}
      </div>
      <div className="text-[10px] text-subtle">{label}</div>
    </div>
  );
}

/** Registry checks a provider passed before it may quote. Derived from the demo record. */
function credentialsOf(p: Provider): string[] {
  const out: string[] = [];
  if (p.country === "IN") out.push("GSTIN");
  if (
    p.country === "IN" &&
    (p.category === "forwarder" ||
      p.category === "customs_broker" ||
      p.category === "shipping_line")
  )
    out.push("IEC");
  if (p.category === "customs_broker") out.push("CHA licence");
  if (p.category === "transporter" && p.country === "IN")
    out.push("Permit & e-Way");
  if (p.capabilities.includes("aeo") || p.badges.some((b) => /aeo/i.test(b)))
    out.push("AEO");
  if (p.country !== "IN") out.push("EORI");
  return out;
}
