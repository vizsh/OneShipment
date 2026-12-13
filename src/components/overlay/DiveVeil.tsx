import { useEffect } from 'react';
import { animate, AnimatePresence, motion, useMotionTemplate, useMotionValue } from 'motion/react';

import { useDive } from '@/components/globe/interact';
import { useShipment } from '@/store/shipment';

/**
 * The iris between the globe and a street-level view. As the camera lands, a ring of
 * night closes on the centre of the screen with the place's name in it; the live scene
 * then opens behind and the veil fades away.
 */
export function DiveVeil() {
  const phase = useDive((s) => s.phase);
  const label = useDive((s) => s.label);
  const sub = useDive((s) => s.sub);
  const r = useMotionValue(120);
  const bg = useMotionTemplate`radial-gradient(circle at 50% 50%, rgb(3 6 13 / 0) ${r}%, rgb(3 6 13 / 0.92) calc(${r}% + 7%), #03060D calc(${r}% + 18%))`;

  useEffect(() => {
    if (phase === 'falling') r.set(120);
    if (phase === 'closing') {
      const quick = useShipment.getState().motionPaused;
      const a = animate(r, 0, {
        duration: quick ? 0 : 0.44,
        ease: [0.7, 0, 0.84, 0],
      });
      return () => a.stop();
    }
  }, [phase, r]);

  const shown = phase === 'closing' || phase === 'opening';
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key="veil"
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[90] grid place-items-center"
          style={{ background: bg }}
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] },
          }}
        >
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12, duration: 0.3 }} className="text-center">
            <div className="text-[20px] font-semibold tracking-tight text-white">{label}</div>
            <div className="mt-1 text-[12.5px] text-white/60">{sub}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
