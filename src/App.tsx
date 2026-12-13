import { lazy, Suspense, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useAgentLoop } from '@/components/agents/useAgentLoop';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Minimize2 } from 'lucide-react';

import { GlobeScene } from '@/components/globe/GlobeScene';
import { probe, setProbePinned, useRide } from '@/components/globe/interact';
import { useCameraMode } from '@/components/globe/cameraMode';
import { RideDeck } from '@/components/hud/RideDeck';
import { DiveVeil } from '@/components/overlay/DiveVeil';
import { earthReady, onEarthMaps } from '@/components/globe/earthTextures';
import { PerfReadout } from '@/components/globe/PerfProbe';
import { PERF } from '@/components/globe/perfFlag';
import { globeShadow } from '@/components/globe/shadowRef';
import { CommandBar } from '@/components/hud/CommandBar';
import { LensControl } from '@/components/hud/LensControl';
import { Timeline } from '@/components/hud/Timeline';
import { Toasts } from '@/components/hud/Toasts';
import { WatchPanel } from '@/components/hud/WatchPanel';
import { WorkspacePanel } from '@/components/hud/WorkspacePanel';
import { GlobeOverlay } from '@/components/overlay/GlobeOverlay';
import { DriverPhone } from '@/components/phone/DriverPhone';
import { BAR_H, GAP, useHudLayout } from '@/components/shell/hudLayout';
import { NAV_BAR_MOBILE, railOffset, useIsMobile } from '@/components/shell/layout';
import { Sidebar } from '@/components/shell/Sidebar';
import { DocXrayModal } from '@/components/xray/DocXrayModal';
import { AutopilotLayer } from '@/components/autopilot/AutopilotLayer';
import { GuidedPath } from '@/components/panel/GuidedPath';
import { SignIn } from '@/components/panel/SignIn';
import { Landing } from '@/components/landing/Landing';
import { useCollab } from '@/store/collab';
import { CommandPalette } from '@/components/shell/CommandPalette';
import { GlossaryPanel } from '@/components/shell/Glossary';
import { LiveBoundary, LiveLoading } from '@/components/live/LiveFallbacks';
import { ROLE_ORDER, ULIP } from '@/data/shipment';
import { LIVE_VIEWS } from '@/data/liveViews';
import { canSee, pathForView, VIEWS, viewFromPath, viewsFor, type ViewId } from '@/lib/routes';
import { STAGE } from '@/lib/stage';
import { useShipment } from '@/store/shipment';

// The twin has its own Canvas, grid and orbit controls: load it on the first dive.
const CargoTwinModal = lazy(() => import('@/components/twin/CargoTwinModal').then((m) => ({ default: m.CargoTwinModal })));
const LIVE_IDS = new Set(LIVE_VIEWS.map((v) => v.id));
const loadLiveView = () => import('@/components/live/LiveView');
const LiveView = lazy(() => loadLiveView().then((m) => ({ default: m.LiveView })));

// Each dashboard is its own chunk, prefetched once the globe is up.
const loaders = {
  desk: () => import('@/components/pages/DeskPage'),
  work: () => import('@/components/pages/WorkPage'),
  command: () => import('@/components/pages/CommandPage'),
  requests: () => import('@/components/pages/RequestsPage'),
  shipments: () => import('@/components/pages/ShipmentsPage'),
  documents: () => import('@/components/pages/DocumentsPage'),
  partners: () => import('@/components/pages/PartnersPage'),
  comms: () => import('@/components/pages/CommsPage'),
  financials: () => import('@/components/pages/FinancialsPage'),
  integrations: () => import('@/components/pages/IntegrationsPage'),
} satisfies Record<Exclude<ViewId, 'tower'>, unknown>;

const PAGES = {
  desk: lazy(loaders.desk),
  work: lazy(loaders.work),
  command: lazy(loaders.command),
  requests: lazy(loaders.requests),
  shipments: lazy(loaders.shipments),
  documents: lazy(loaders.documents),
  partners: lazy(loaders.partners),
  comms: lazy(loaders.comms),
  financials: lazy(loaders.financials),
  integrations: lazy(loaders.integrations),
};

/** Connector chatter: every few seconds one ULIP API reports in and pulses its beam. */
function useUlipStream() {
  useEffect(() => {
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const c = ULIP[i % ULIP.length];
      const msg = c.messages[Math.floor(i / ULIP.length) % c.messages.length];
      useShipment.getState().pushUlip(c.id, msg);
      i++;
      timer = setTimeout(next, 5200 + ((i * 1777) % 3400));
    };
    timer = setTimeout(next, 2400);
    return () => clearTimeout(timer);
  }, []);
}

/** The workspace panel is an overlay below 1100px: close it whenever the window gets that narrow. */
function useResponsivePanel() {
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1099px)');
    const sync = () => {
      const s = useShipment.getState();
      if (mq.matches && s.panelOpen) s.togglePanel();
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
}

/** Keeps the store's view and the address bar in step, both ways. */
function useRouteSync() {
  useEffect(() => {
    const onPop = () => useShipment.getState().setView(viewFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    // Normalise unknown paths to the Control Tower's.
    const v = useShipment.getState().view;
    if (window.location.pathname !== pathForView(v)) window.history.replaceState(null, '', pathForView(v) + window.location.search);
    const unsub = useShipment.subscribe((s, prev) => {
      if (s.view === prev.view) return;
      const path = pathForView(s.view);
      if (window.location.pathname !== path) window.history.pushState(null, '', path + window.location.search);
      document.title = s.view === 'tower' ? 'One Shipment · One Platform' : `${viewsFor(useCollab.getState().persona).find((x) => x.id === s.view)?.label ?? VIEWS.find((x) => x.id === s.view)?.label} · One Platform`;
    });
    return () => {
      window.removeEventListener('popstate', onPop);
      unsub();
    };
  }, []);
}

/** `?live=<id>` opens that live view straight away (a link someone can share); closing it drops the parameter. */
function useLiveLink() {
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('live');
    if (id && LIVE_IDS.has(id)) useShipment.getState().enterLive(id);
    return useShipment.subscribe((s, prev) => {
      if (s.live === prev.live) return;
      const q = new URLSearchParams(window.location.search);
      if (s.live) q.set('live', s.live);
      else q.delete('live');
      const search = q.toString();
      window.history.replaceState(null, '', window.location.pathname + (search ? `?${search}` : ''));
    });
  }, []);
}

/** The signed-in seat drives the shipment role, so every view answers for that seat. */
function useSeatSync() {
  useEffect(() => {
    const apply = (p: ReturnType<typeof useCollab.getState>['persona']) => {
      if (!p) return;
      const role = p === 'driver' ? 'transporter' : p;
      if (useShipment.getState().role !== role) useShipment.getState().setRole(role);
    };
    // A seat only reaches its own pages: a link or the back button to another seat's
    // page lands on its route panel instead.
    const guard = () => {
      const p = useCollab.getState().persona;
      const v = useShipment.getState().view;
      if (p && !canSee(p, v)) useShipment.getState().setView('desk');
    };
    apply(useCollab.getState().persona);
    guard();
    const offCollab = useCollab.subscribe((s, prev) => {
      if (s.persona !== prev.persona) {
        apply(s.persona);
        guard();
      }
    });
    const offShip = useShipment.subscribe((s, prev) => {
      if (s.view !== prev.view) guard();
    });
    return () => {
      offCollab();
      offShip();
    };
  }, []);
}

function usePrefetchPages() {
  useEffect(() => {
    const run = () => {
      Object.values(loaders).forEach((load) => void load());
      // The live views too, so the first one opens without waiting for its code.
      void loadLiveView();
    };
    const id = window.setTimeout(run, 2500);
    return () => window.clearTimeout(id);
  }, []);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const s = useShipment.getState();
      // ⌘K / Ctrl+K opens the shipment switcher on the Control Tower, even from a field.
      // Everywhere else (dashboards, live views) it opens the command palette instead.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && s.view === 'tower' && !s.live) {
        e.preventDefault();
        if (s.focusMode) s.setFocusMode(false);
        s.setSwitcher(!s.switcherOpen);
        return;
      }
      if (el.closest('input, textarea, select, [role="slider"], [contenteditable="true"]') || e.metaKey || e.ctrlKey) return;
      // Alt/Option + 1–7 jumps between workspaces. e.code, because Option+digit types a symbol on macOS.
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (e.altKey && digit) {
        e.preventDefault();
        const target = viewsFor(useCollab.getState().persona)[Number(digit[1]) - 1];
        if (target) s.setView(target.id);
        return;
      }
      if (e.altKey) return;
      if (e.key === '[') {
        s.toggleNav();
        return;
      }
      if (e.key === 'Escape') {
        if (s.live) s.exitLive();
        else if (s.site) s.exitSite();
        else if (s.xrayOpen) s.setXray(false);
        else if (s.twin !== 'closed') s.closeTwin();
        else if (s.phoneOpen) s.setPhone(false);
        else if (probe.pinned) setProbePinned(null);
        else if (useRide.getState().active) {
          useRide.getState().stop();
          useCameraMode.getState().set('corridor');
        }
        else if (s.focusMode) s.setFocusMode(false);
        return;
      }
      // F toggles focus mode (globe only, for presenting).
      if (s.site || s.live) return; // Keys belong to the site twin or live view while it is open.
      if (e.key.toLowerCase() === 'f' && s.view === 'tower' && !s.xrayOpen && s.twin === 'closed') {
        s.setFocusMode(!s.focusMode);
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= 4 && !s.xrayOpen && s.twin === 'closed' && s.view === 'tower') s.setRole(ROLE_ORDER[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function App() {
  const tick = useShipment((s) => s.tick);
  const view = useShipment((s) => s.view);
  const collapsed = useShipment((s) => s.navCollapsed);
  const twinLoaded = useShipment((s) => s.twinLoaded);
  const liveLoaded = useShipment((s) => s.liveLoaded);
  const live = useShipment((s) => s.live);
  const mobile = useIsMobile();
  const tower = view === 'tower';

  useEffect(() => {
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [tick]);
  useUlipStream();
  useShortcuts();
  useResponsivePanel();
  useRouteSync();
  useLiveLink();
  usePrefetchPages();
  useSeatSync();
  useAgentLoop();
  const signedIn = useCollab((s) => s.persona !== null);
  const [entered, setEntered] = useState(false);
  const startTour = () => {
    useCollab.getState().signIn('exporter');
    useCollab.getState().setTour(0);
    useShipment.getState().setView('desk');
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative h-full w-full overflow-hidden" style={{ '--rail': `${railOffset(collapsed, mobile)}px`, '--navb': mobile ? `${NAV_BAR_MOBILE}px` : '0px' } as CSSProperties}>
      {/* Control Tower. Never unmounted: hidden with CSS and its render loop paused, so
          coming back is instant, with the camera and scene exactly as they were. */}
      <motion.div
        className="absolute inset-0"
        initial={false}
        animate={{ opacity: tower ? 1 : 0, scale: tower ? 1 : 0.985 }}
        transition={{ duration: tower ? 0.42 : 0.26, ease: [0.16, 1, 0.3, 1] }}
        style={{ pointerEvents: tower ? 'auto' : 'none' }}
        aria-hidden={!tower}
        inert={!tower}
      >
        <ControlTower active={tower} />
      </motion.div>

      {/* Dashboards, right of the rail. The container itself is click-through: on the
          Control Tower it is empty and must not swallow the globe's drag, zoom and picking. */}
      <div className="pointer-events-none absolute top-0 right-[var(--ap-w,0px)] bottom-[var(--navb)] left-[var(--rail)] transition-[left,right] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
        <AnimatePresence initial={false}>
          {!tower && (
            <motion.main
              key={view}
              className="pointer-events-auto absolute inset-0 bg-[radial-gradient(120%_95%_at_50%_8%,var(--color-porcelain)_0%,var(--color-studio-2)_60%,var(--color-studio)_100%)]"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] } }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.14 } }}
            >
              <Suspense fallback={<PageSkeleton />}>
                <Page view={view} />
              </Suspense>
            </motion.main>
          )}
        </AnimatePresence>
      </div>

      <Sidebar />

      {/* Toasts float above whichever workspace is showing: centred over the globe on the Control Tower. */}
      {tower ? (
        <TowerToasts />
      ) : (
        <div className="pointer-events-none absolute right-[calc(24px+var(--ap-w,0px))] bottom-[calc(88px+var(--navb))] z-40 flex justify-end max-md:right-4 max-md:left-[calc(var(--rail)+16px)]">
          <Toasts />
        </div>
      )}

      <DocXrayModal />
      {twinLoaded && (
        <Suspense fallback={null}>
          <CargoTwinModal />
        </Suspense>
      )}
      {liveLoaded && (
        <LiveBoundary resetKey={live}>
          <Suspense fallback={<LiveLoading phase="code" />}>
            <LiveView />
          </Suspense>
        </LiveBoundary>
      )}
      <DiveVeil />
      <CommandPalette />
      <GlossaryPanel />
      {signedIn && <AutopilotLayer />}
      {signedIn && <GuidedPath />}
      <AnimatePresence>
        {!signedIn && (entered ? <SignIn key="signin" onBack={() => setEntered(false)} /> : <Landing key="landing" onEnter={() => setEntered(true)} onTour={startTour} />)}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

function TowerToasts() {
  const layout = useHudLayout();
  return (
    <div
      data-stage={STAGE}
      className="pointer-events-none absolute z-40 flex justify-center"
      style={{ top: BAR_H + GAP * 2, left: layout.free.left, right: window.innerWidth - layout.free.right }}
    >
      <Toasts />
    </div>
  );
}

function Page({ view }: { view: Exclude<ViewId, 'tower'> }) {
  const C = PAGES[view];
  return <C />;
}

function PageSkeleton() {
  return (
    <div className="mx-auto max-w-[1480px] px-6 pt-6">
      <div className="h-3 w-32 animate-pulse rounded bg-slate-900/[0.06]" />
      <div className="mt-3 h-6 w-80 animate-pulse rounded bg-slate-900/[0.06]" />
      <div className="mt-6 grid grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[120px] animate-pulse rounded-[8px] bg-paper/70" />
        ))}
      </div>
    </div>
  );
}

function ControlTower({ active }: { active: boolean }) {
  const twin = useShipment((s) => s.twin);
  const selected = useShipment((s) => s.selected);
  const focusMode = useShipment((s) => s.focusMode);
  const switcherOpen = useShipment((s) => s.switcherOpen);
  const setSwitcher = useShipment((s) => s.setSwitcher);
  const layout = useHudLayout();
  return (
    // The dark stage's own ground, the backdrop's darkest stop, so a globe that is not drawing
    // (a graphics failure, the first frame) never shows the light studio sweep behind it.
    <div data-stage={STAGE} className={STAGE === 'dark' ? 'absolute inset-0 bg-[#03060D]' : 'absolute inset-0'}>
      <motion.div
        className="absolute inset-0"
        animate={{ scale: twin === 'open' ? 1.04 : 1, opacity: twin === 'open' ? 0.6 : 1 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      >
        {/* Diffused contact shadow, behind the transparent canvas; placed per frame. The light stage only. */}
        {STAGE === 'light' && (
          <div
            ref={(el) => {
              globeShadow.current = el;
            }}
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 rounded-[50%] opacity-0 blur-[14px] will-change-transform"
            style={{ background: 'radial-gradient(closest-side, rgba(15,23,42,0.20), rgba(15,23,42,0.08) 55%, rgba(15,23,42,0) 100%)' }}
          />
        )}
        <GlobeScene active={active} />
        <GlobeOverlay />
      </motion.div>

      {/* The HUD: four persistent surfaces (rail, command bar, context panel, timeline) plus the lens control. */}
      <main aria-labelledby="tower-title" className="pointer-events-none absolute inset-0 z-10">
        <h1 id="tower-title" className="sr-only">
          Control Tower · {selected}
        </h1>
        <div className="absolute z-30" style={{ top: GAP, left: layout.rail + GAP, right: GAP }}>
          <CommandBar switcherOpen={switcherOpen} onSwitcher={setSwitcher} />
        </div>
        <GlobeLoading />
        <WatchPanel />
        <LensControl />
        <WorkspacePanel />
        <Timeline />
        <RideDeck />
        <AnimatePresence>{focusMode && <FocusExit key="focus" />}</AnimatePresence>
      </main>
      {PERF && <PerfReadout />}

      {!focusMode && <DriverPhone />}
    </div>
  );
}

/** Until the first surface map lands there is only black space: say what is coming. */
function GlobeLoading() {
  const ready = useSyncExternalStore(onEarthMaps, earthReady, () => true);
  const { free } = useHudLayout();
  return (
    <AnimatePresence>
      {!ready && STAGE === 'dark' && (
        <motion.div exit={{ opacity: 0 }} transition={{ duration: 0.6 }} className="absolute inset-y-0 grid place-items-center" style={{ left: free.left, width: free.right - free.left }} role="status">
          <div className="text-center text-[13px] text-white/70">
            <div className="mx-auto mb-5 h-[46vh] w-[46vh] animate-pulse rounded-full bg-[radial-gradient(circle_at_35%_30%,#1d3a5c,#0a1626_60%,#050a14)] shadow-[0_0_60px_-10px_rgb(90_150_255/0.35)]" />
            Loading satellite imagery…
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Focus mode's way back, for pointer users; Esc does the same. */
function FocusExit() {
  const setFocusMode = useShipment((s) => s.setFocusMode);
  return (
    <motion.button
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      onClick={() => setFocusMode(false)}
      className="glass pointer-events-auto absolute right-3 z-30 flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold text-ink"
      style={{ top: BAR_H + GAP * 2 }}
    >
      <Minimize2 size={14} className="text-muted" /> Exit focus <kbd className="num ml-1 rounded-md px-1.5 py-px text-[11px] text-muted hud-sunken">Esc</kbd>
    </motion.button>
  );
}
