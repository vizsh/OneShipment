/**
 * The story, as captions: what the autopilot is doing and why, word by word in step with
 * the voice. Bottom centre of the free screen on desktop, top on a phone (the panel and
 * tab bar own the bottom there). Controls: voice on/off, which voice, skip the line, hide.
 */
import { AnimatePresence, motion } from 'motion/react';
import { Captions, ChevronsRight, Volume2, VolumeX } from 'lucide-react';
import clsx from 'clsx';
import { useMemo } from 'react';

import { skipLine, speechSupported, unlock, useNarration } from '@/autopilot/narrator';
import { isActive, useAutopilot } from '@/autopilot/store';
import { useIsMobile } from '@/components/shell/layout';

export function StoryBar() {
  const status = useAutopilot((s) => s.status);
  const line = useNarration((s) => s.line);
  const captionsOn = useNarration((s) => s.captionsOn);
  const mobile = useIsMobile();
  const show = isActive(status) || !!line;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="story"
          data-autopilot-ui
          data-testid="story-bar"
          role="region"
          aria-label="Autopilot story"
          initial={{ opacity: 0, y: mobile ? -10 : 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: mobile ? -10 : 10 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className={clsx('pointer-events-none fixed z-[86] flex justify-center px-3', mobile ? 'inset-x-0 top-2' : 'bottom-5')}
          style={mobile ? undefined : { left: 0, right: 'var(--ap-w, 0px)' }}
        >
          <div
            className={clsx(
              'pointer-events-auto w-full overflow-hidden rounded-[10px] border border-white/10 bg-[rgb(20_26_24/0.96)] text-white shadow-[0_18px_48px_-18px_rgb(0_0_0/0.6)]',
              captionsOn ? 'max-w-[720px]' : 'max-w-max',
            )}
          >
            <div className="flex items-center gap-2 px-3.5 pt-2.5 pb-1">
              <span className="truncate text-[10.5px] font-semibold tracking-[0.08em] text-white/55 uppercase">{line?.heading ?? 'Autopilot'}</span>
              <span className="flex-1" />
              <VoiceControls />
            </div>
            {captionsOn && (
              <p className="min-h-[2.6em] px-3.5 pb-3 text-[15px] leading-[1.45] font-medium max-sm:text-[13.5px]" aria-live="polite" data-testid="story-line">
                {line ? <Spoken text={line.text} /> : <span className="text-white/45">…</span>}
              </p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Words told so far in full white, the rest of the line dimmed. */
function Spoken({ text }: { text: string }) {
  // Subscribed here, so a new word re-renders two spans, not the whole bar.
  const progress = useNarration((s) => s.progress);
  const cut = Math.min(text.length, progress);
  return (
    <>
      <span>{text.slice(0, cut)}</span>
      <span className="text-white/38 transition-colors">{text.slice(cut)}</span>
    </>
  );
}

export function VoiceControls({ compact = false }: { compact?: boolean }) {
  const voiceOn = useNarration((s) => s.voiceOn);
  const captionsOn = useNarration((s) => s.captionsOn);
  const voices = useNarration((s) => s.voices);
  const voiceURI = useNarration((s) => s.voiceURI);
  const speaking = useNarration((s) => s.speaking);
  const set = useNarration((s) => s.set);
  const line = useNarration((s) => s.line);
  const supported = speechSupported();
  const best = useMemo(() => voices[0]?.uri ?? '', [voices]);
  const btn = 'grid h-7 w-7 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white';

  return (
    <div className="flex items-center gap-0.5">
      {supported && (
        <button
          className={clsx(btn, voiceOn && 'text-white')}
          onClick={() => {
            if (!voiceOn) unlock();
            set({ voiceOn: !voiceOn });
          }}
          aria-pressed={voiceOn}
          aria-label={voiceOn ? 'Turn the voice off' : 'Turn the voice on'}
          title={voiceOn ? 'Voice on' : 'Voice off'}
          data-testid="voice-toggle"
        >
          {voiceOn ? <Volume2 size={15} className={clsx(speaking && 'animate-pulse')} /> : <VolumeX size={15} />}
        </button>
      )}
      {supported && voiceOn && voices.length > 1 && !compact && (
        <select
          aria-label="Voice"
          value={voiceURI ?? best}
          onChange={(e) => set({ voiceURI: e.target.value === best ? null : e.target.value })}
          className="h-7 max-w-[170px] truncate rounded-md bg-white/8 px-1.5 text-[11.5px] text-white/85 outline-none hover:bg-white/14 max-sm:max-w-[110px]"
        >
          {voices.map((v) => (
            <option key={v.uri} value={v.uri} className="text-ink">
              {v.name.replace(/^(Microsoft|Google)\s+/, '').replace(/\s*Online \(Natural\)/, ' (natural)')} · {v.lang}
            </option>
          ))}
        </select>
      )}
      <button className={btn} onClick={() => skipLine()} disabled={!line} aria-label="Skip this line" title="Skip this line">
        <ChevronsRight size={15} />
      </button>
      <button className={clsx(btn, captionsOn && 'text-white')} onClick={() => set({ captionsOn: !captionsOn })} aria-pressed={captionsOn} aria-label={captionsOn ? 'Hide captions' : 'Show captions'} title="Captions">
        <Captions size={15} />
      </button>
    </div>
  );
}
