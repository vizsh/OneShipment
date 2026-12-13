/**
 * Everything the autopilot puts on screen, mounted once in App: the launcher, the side
 * panel (chat, then mission log and controls), the ghost cursor and spotlight, the
 * approval gate, the partner portals, the summary, the demo-network badge and the Control Tower's
 * "Fly the route" control. Also the run's global behaviour: Space/Esc, pause on any
 * click outside the autopilot UI, and `?autopilot=demo`.
 */
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ClipboardList, MessageCircleQuestion, Navigation, Radio, Route, Sparkles, X } from 'lucide-react';
import clsx from 'clsx';

import { useAssistant } from '@/assistant/store';
import { disposeRun, getEngine, simulatedActive, startRun } from '@/autopilot/controller';
import { useAutopilotTarget } from '@/autopilot/registry';
import { isActive, useAutopilot } from '@/autopilot/store';
import { T } from '@/autopilot/targets';
import { AskPanel } from '@/components/assistant/AskPanel';
import { PartnerPortal } from '@/components/portals/PartnerPortal';
import { GAP, LENS_H, TIMELINE_H } from '@/components/shell/hudLayout';
import { useIsMobile } from '@/components/shell/layout';
import { useShipment } from '@/store/shipment';
import { ApprovalGate } from './ApprovalGate';
import { AutopilotChat } from './AutopilotChat';
import { AutopilotControls } from './AutopilotControls';
import { ConnectorWindow } from './ConnectorWindow';
import { GhostCursor } from './GhostCursor';
import { MissionLog } from './MissionLog';
import { MissionSummary } from './MissionSummary';
import { Spotlight } from './Spotlight';
import { StoryBar } from './StoryBar';
import { bootDemo, bootScenario, PANEL_W } from './boot';
import { confirmStop } from './ui';

export function AutopilotLayer() {
  useRunKeys();
  useOutsidePause();
  useDemoLink();
  usePanelInset();
  return (
    <>
      <Launcher />
      <Panel />
      <TowerTrack />
      <GhostCursor />
      <Spotlight />
      <ApprovalGate />
      <PartnerPortal />
      <ConnectorWindow />
      <MissionSummary />
      <StoryBar />
    </>
  );
}

/* --- Panel ------------------------------------------------------------------------- */

function Panel() {
  const open = useAutopilot((s) => s.chatOpen);
  const setOpen = useAutopilot((s) => s.setChatOpen);
  const status = useAutopilot((s) => s.status);
  const hasLog = useAutopilot((s) => s.log.length > 0);
  const mobile = useIsMobile();
  const showLog = hasLog && status !== 'idle';
  const tab = usePanelTab();
  const width = usePanelWidth();
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          data-autopilot-ui
          aria-label="Shipment Autopilot"
          className={clsx(
            'glass-strong fixed z-[70] flex flex-col overflow-hidden',
            mobile ? 'inset-0 rounded-none' : 'top-3 right-3 bottom-3 rounded-[8px] max-[1099px]:shadow-[0_24px_60px_-20px_rgb(15_23_42/0.45)]',
          )}
          style={mobile ? undefined : { width, transition: 'width 0.28s cubic-bezier(0.16, 1, 0.3, 1)' }}
          initial={mobile ? { y: 40, opacity: 0 } : { x: 24, opacity: 0 }}
          animate={{ x: 0, y: 0, opacity: 1 }}
          exit={mobile ? { y: 40, opacity: 0 } : { x: 24, opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        >
          <header className="flex items-center gap-2 border-b border-hairline px-4 py-3">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-gold text-gold-ink">
              <Sparkles size={14} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold text-ink">Shipment Autopilot</div>
              {tab === 'ask' ? <div className="text-[11px] text-subtle">Ask anything about the shipment, from your seat</div> : <DemoBadge />}
            </div>
            <SummaryButton />
            <button onClick={() => setOpen(false)} aria-label="Close autopilot" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-slate-900/5 hover:text-ink">
              <X size={15} />
            </button>
          </header>
          <PanelTabs />
          <div className="min-h-0 flex-1 overflow-y-auto">{tab === 'ask' ? <AskPanel /> : showLog ? <MissionLog /> : <AutopilotChat />}</div>
          {tab === 'plan' && <AutopilotControls />}
          {tab === 'plan' && showLog && !isActive(status) && <AfterRun />}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

/** Ask (the assistant) or Plan (the autopilot). A running mission always shows Plan. */
function usePanelTab(): 'ask' | 'plan' {
  const chosen = useAssistant((s) => s.tab);
  const running = useAutopilot((s) => s.status !== 'idle' && s.log.length > 0);
  const briefed = useAutopilot((s) => !!s.brief.text);
  if (running) return 'plan';
  return chosen ?? (briefed ? 'plan' : 'ask');
}

/** The Ask tab can widen for tables; the docked inset follows. */
function usePanelWidth(): number {
  const tab = usePanelTab();
  const wide = useAssistant((s) => s.wide);
  return tab === 'ask' && wide ? 640 : PANEL_W;
}

function PanelTabs() {
  const tab = usePanelTab();
  const running = useAutopilot((s) => isActive(s.status));
  const set = useAssistant((s) => s.setTab);
  const items = [
    { id: 'ask' as const, label: 'Ask', icon: MessageCircleQuestion },
    { id: 'plan' as const, label: 'Plan a shipment', icon: Route },
  ];
  return (
    <div role="tablist" aria-label="Autopilot mode" className="flex gap-1 border-b border-hairline px-3 py-1.5">
      {items.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={tab === t.id}
          disabled={running && t.id === 'ask'}
          onClick={() => set(t.id)}
          data-testid={`panel-tab-${t.id}`}
          className={clsx('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-colors disabled:opacity-40', tab === t.id ? 'bg-ink text-paper' : 'text-muted hover:bg-slate-900/5 hover:text-ink')}
        >
          <t.icon size={13} /> {t.label}
        </button>
      ))}
    </div>
  );
}

function AfterRun() {
  const status = useAutopilot((s) => s.status);
  const newBrief = () => {
    disposeRun();
    const s = useAutopilot.getState();
    s.resetRun();
    s.setBrief({ text: '', base: null, intent: null, answers: {}, source: null, reason: null, parsing: false, error: null, scenario: null, diagnosis: null, status: false });
  };
  return (
    <div className="flex items-center gap-2 border-t border-hairline px-4 py-2.5 text-[12px]" data-autopilot-ui>
      <span className="text-subtle">{status === 'done' ? 'Mission complete.' : status === 'stopped' ? 'Stopped.' : 'The run ended with an error.'}</span>
      <button className="ml-auto rounded-lg px-2.5 py-1.5 font-semibold text-cobalt hover:bg-cobalt-soft" onClick={() => startRun()}>
        Run again
      </button>
      <button className="rounded-lg px-2.5 py-1.5 font-semibold text-muted hover:bg-slate-900/5" onClick={newBrief}>
        New brief
      </button>
    </div>
  );
}

function SummaryButton() {
  const shown = useAutopilot((s) => s.status !== 'idle' && s.log.length > 0);
  const setSummaryOpen = useAutopilot((s) => s.setSummaryOpen);
  const ref = useAutopilotTarget<HTMLButtonElement>(shown ? T.summary.open : null, { click: () => setSummaryOpen(true) });
  if (!shown) return null;
  return (
    <button ref={ref} onClick={() => setSummaryOpen(true)} aria-label="Mission summary" title="Mission summary" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-slate-900/5 hover:text-ink">
      <ClipboardList size={15} />
    </button>
  );
}

/** Shown whenever the simulated transport is in use. */
export function DemoBadge() {
  const on = useAutopilot((s) => s.status !== 'idle' || s.outbound.length > 0) || simulatedActive();
  if (!on) return <div className="text-[11px] text-subtle">Plain English in, a planned shipment out</div>;
  return (
    <div className="inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap text-violet" data-testid="demo-badge">
      <Radio size={10} /> Demo network: simulated partners
    </div>
  );
}

/* --- Launcher ---------------------------------------------------------------------- */

function Launcher() {
  const open = useAutopilot((s) => s.chatOpen);
  const setOpen = useAutopilot((s) => s.setChatOpen);
  const active = useAutopilot((s) => isActive(s.status));
  const tower = useShipment((s) => s.view === 'tower');
  const mobile = useIsMobile();
  const bottom = tower ? TIMELINE_H + GAP * 2 + (mobile ? 64 : 0) : mobile ? 64 + 16 : 24;
  return (
    <AnimatePresence>
      {!open && (
        <motion.button
          data-autopilot-ui
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          onClick={() => setOpen(true)}
          aria-label="Open Shipment Autopilot"
          className="fixed right-4 z-[60] inline-flex h-12 items-center gap-2 rounded-full bg-gold pr-4 pl-3.5 text-[13px] font-semibold text-gold-ink shadow-[0_14px_30px_-12px_rgb(232_181_74/0.75)] transition-[filter] hover:brightness-110"
          style={{ bottom }}
        >
          <Sparkles size={16} />
          {active ? 'Autopilot running' : 'Autopilot'}
          {active && <span className="h-2 w-2 animate-pulse rounded-full bg-gold-ink" />}
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/* --- Control Tower: fly the planned route ------------------------------------------ */

function TowerTrack() {
  const id = useAutopilot((s) => s.ws.consignmentId);
  const tower = useShipment((s) => s.view === 'tower');
  const live = useShipment((s) => s.live);
  const fly = () => id && useShipment.getState().trackShipment(id);
  const shown = !!id && tower && !live;
  const ref = useAutopilotTarget<HTMLButtonElement>(shown ? T.tower.track : null, { click: fly });
  if (!shown) return null;
  return (
    <button
      ref={ref}
      data-autopilot-ui
      onClick={fly}
      className="glass fixed z-[35] inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-semibold text-ink"
      style={{ bottom: TIMELINE_H + LENS_H + GAP * 3 + 8, left: 'calc(var(--rail) + 12px)' }}
    >
      <Navigation size={13} className="text-gold" /> {id} · Fly the planned route
    </button>
  );
}

/* --- Behaviour --------------------------------------------------------------------- */

function useRunKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useAutopilot.getState();
      const el = e.target as HTMLElement;
      if (!isActive(s.status)) {
        // Esc closes the summary, else the panel, when nothing is running.
        if (e.key === 'Escape' && s.summaryOpen) return s.setSummaryOpen(false);
        if (e.key === 'Escape' && s.chatOpen && !s.summaryOpen && !s.ws.reviewOpen && el.closest('[data-autopilot-ui]')) s.setChatOpen(false);
        return;
      }
      if (el.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === ' ' && !el.closest('button, [role="radio"]') && s.status !== 'awaitingApproval') {
        e.preventDefault();
        if (s.status === 'paused') getEngine()?.resume();
        else getEngine()?.pause();
      } else if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        confirmStop(() => getEngine()?.stop());
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

/** The autopilot always yields: any click outside its own UI pauses the run. */
function useOutsidePause() {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (useAutopilot.getState().status !== 'running') return;
      const el = e.target as Element | null;
      if (el?.closest?.('[data-autopilot-ui]')) return;
      getEngine()?.pause({ kind: 'outside' });
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, []);
}

/** `?autopilot=demo` plays the golden sentence with a fixed seed; `&speed=8` for tests. */
function useDemoLink() {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const which = q.get('autopilot');
    if (which === 'demo') bootDemo(Number(q.get('speed')));
    else if (which) bootScenario(which, { speed: Number(q.get('speed')) });
  }, []);
}

/** Dashboards make room for the docked panel on wide screens. */
function usePanelInset() {
  const open = useAutopilot((s) => s.chatOpen);
  const width = usePanelWidth();
  const [wide, setWide] = useState(() => window.innerWidth >= 1100);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1100px)');
    const sync = () => setWide(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    document.documentElement.style.setProperty('--ap-w', open && wide ? `${width + 12}px` : '0px');
  }, [open, wide, width]);
}
