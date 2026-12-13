/**
 * The ghost cursor: a large agent pointer the autopilot moves on a curved path, with a
 * glow, an action pill and a click ripple. Purely visual: rendered in a portal, fixed,
 * pointer-events none.
 *
 * It always shows and travels, even when the system asks for reduced motion: the pointer
 * is what the run is showing, not decoration. The page's own animations still obey the
 * setting.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';

import { useAutopilot } from '@/autopilot/store';
import { bezierPath } from './cursorPath';

const SIZE = 76;

export function GhostCursor() {
  const cursor = useAutopilot((s) => s.cursor);
  // The path is worked out in the same render as the move, so the cursor never spends a
  // frame heading for its old target before turning toward the new one.
  const [at, setAt] = useState({ x: cursor.x, y: cursor.y });
  const [path, setPath] = useState<{ xs: number[]; ys: number[] }>({ xs: [cursor.x], ys: [cursor.y] });
  if (at.x !== cursor.x || at.y !== cursor.y) {
    setAt({ x: cursor.x, y: cursor.y });
    setPath(bezierPath(at, { x: cursor.x, y: cursor.y }));
  }

  return createPortal(
    <MotionConfig reducedMotion="never">
      <AnimatePresence>
        {cursor.visible && (
          <motion.div
            key="ghost"
            aria-hidden
            data-testid="ghost-cursor"
            className="pointer-events-none fixed top-0 left-0 z-[90] will-change-transform"
            initial={{ opacity: 0, x: path.xs[0], y: path.ys[0] }}
            animate={{ opacity: 1, x: path.xs, y: path.ys }}
            exit={{ opacity: 0 }}
            transition={{
              x: { duration: cursor.moveMs / 1000, ease: [0.45, 0, 0.2, 1] },
              y: { duration: cursor.moveMs / 1000, ease: [0.45, 0, 0.2, 1] },
              opacity: { duration: 0.2 },
            }}
          >
            {/* A soft pulse under the tip, so the pointer reads as alive. */}
            <span
              className="absolute -top-[34px] -left-[34px] h-[68px] w-[68px] animate-pulse rounded-full"
              style={{ background: 'radial-gradient(closest-side, rgb(232 181 74 / 0.42), rgb(232 181 74 / 0))' }}
            />
            <Ripple n={cursor.clicks} />
            <svg width={SIZE} height={SIZE} viewBox="0 0 32 32" className="relative -translate-x-[9px] -translate-y-[6px] drop-shadow-[0_10px_20px_rgb(0_0_0/0.5)]">
              <path d="M6 3.5 L26 15.2 L16.6 17.4 L12.4 27 Z" fill="#E8B54A" stroke="#1A1406" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M8.6 7.6 L21.4 15 L15.3 16.4" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
            <motion.span
              key={cursor.label || 'agent'}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="absolute top-[56px] left-[44px] flex max-w-[300px] items-center gap-1.5 truncate rounded-full bg-[#1A1406] py-1.5 pr-3.5 pl-2.5 text-[13.5px] font-semibold whitespace-nowrap text-[#F7E3B5] shadow-[0_10px_24px_-8px_rgb(0_0_0/0.6)] ring-1 ring-[#E8B54A]/60"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#E8B54A]" />
              {cursor.label || 'Autopilot'}
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>,
    document.body,
  );
}

function Ripple({ n }: { n: number }) {
  if (!n) return null;
  return (
    <motion.span
      key={n}
      className="absolute -top-[36px] -left-[36px] h-[72px] w-[72px] rounded-full border-[3px] border-gold"
      initial={{ scale: 0.3, opacity: 0.95 }}
      animate={{ scale: 1.6, opacity: 0 }}
      transition={{ duration: 0.55, ease: 'easeOut' }}
    />
  );
}
