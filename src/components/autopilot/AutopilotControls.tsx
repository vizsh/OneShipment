/**
 * Run controls: Pause/Resume (Space), Skip stage, Stop (Esc, with confirm), speed.
 * Also the friendly pause card when a target can't be found.
 */
import { Pause, Play, RotateCw, SkipForward, Square } from 'lucide-react';
import clsx from 'clsx';

import { getEngine } from '@/autopilot/controller';
import { silence } from '@/autopilot/narrator';
import { useAutopilot, type Speed } from '@/autopilot/store';
import { confirmStop, STAGE_TITLE } from './ui';

const SPEEDS: Speed[] = [0.5, 1, 2, 4];

export function AutopilotControls() {
  const status = useAutopilot((s) => s.status);
  const pause = useAutopilot((s) => s.pause);
  const speed = useAutopilot((s) => s.speed);
  const setSpeed = useAutopilot((s) => s.setSpeed);
  const stage = useAutopilot((s) => s.stage);
  const step = useAutopilot((s) => s.stepIndex);
  const count = useAutopilot((s) => s.stepCount);
  const live = status === 'running' || status === 'paused' || status === 'awaitingApproval';
  if (!live) return null;
  const engine = getEngine();
  const paused = status === 'paused';
  const btn = 'inline-flex h-8 items-center gap-1.5 rounded-lg px-2 whitespace-nowrap text-[12px] font-semibold transition-colors hover:bg-slate-900/[0.06] disabled:opacity-40';

  return (
    <div className="border-t border-hairline bg-paper/60 px-3 py-2.5" data-autopilot-ui>
      {pause?.kind === 'target' && (
        <div role="alert" className="mb-2 rounded-xl bg-amber-soft px-3 py-2 text-[12px] text-ink">
          Couldn&rsquo;t find {pause.label}.
          <div className="mt-1.5 flex gap-1.5">
            <button className={clsx(btn, 'bg-paper')} onClick={() => engine?.resume()}>
              <RotateCw size={12} /> Retry
            </button>
            <button className={clsx(btn, 'bg-paper')} onClick={() => {
              silence();
              engine?.skipStage();
            }}>
              <SkipForward size={12} /> Skip stage
            </button>
            <button className={clsx(btn, 'bg-paper text-crimson')} onClick={() => confirmStop(() => getEngine()?.stop())}>
              <Square size={11} /> Stop
            </button>
          </div>
        </div>
      )}
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-subtle">
        <span className="truncate">
          {stage ? STAGE_TITLE[stage] : 'Starting'}
        </span>
        <span className="num shrink-0">{Math.min(100, Math.round((step / Math.max(1, count)) * 100))}%</span>
      </div>
      <div className="mb-2 h-1 overflow-hidden rounded-full bg-slate-900/[0.07]">
        <div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${(step / Math.max(1, count)) * 100}%` }} />
      </div>
      <div className="flex items-center gap-1">
        <button className={btn} disabled={status === 'awaitingApproval'} onClick={() => (paused ? engine?.resume() : engine?.pause())} aria-keyshortcuts="Space" data-action="pause">
          {paused ? <Play size={13} /> : <Pause size={13} />} {paused ? 'Resume' : 'Pause'}
        </button>
        <button className={btn} onClick={() => {
              silence();
              engine?.skipStage();
            }} data-action="skip-stage" title="Skip this stage">
          <SkipForward size={13} /> Skip
        </button>
        <button className={clsx(btn, 'hover:text-crimson')} onClick={() => confirmStop(() => getEngine()?.stop())} aria-keyshortcuts="Escape" data-action="stop">
          <Square size={12} /> Stop
        </button>
        <div role="radiogroup" aria-label="Speed" className="ml-auto flex rounded-lg p-0.5 shadow-[inset_0_0_0_1px_var(--hud-ring)]">
          {SPEEDS.map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={speed === v}
              onClick={() => setSpeed(v)}
              className={clsx('num h-7 rounded-md px-1.5 text-[11px] font-semibold', speed === v ? 'bg-ink text-paper' : 'text-muted hover:text-ink')}
            >
              {v}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
