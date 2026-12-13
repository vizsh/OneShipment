import { Suspense, useLayoutEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';

import { SITE_TWINS } from '@/data/sites';
import { useShipment } from '@/store/shipment';
import { DARK_STAGE } from '@/lib/stage';
import { AnchorProjector } from './anchors';
import { Atmosphere, AtmosphereScatter } from './Atmosphere';
import { Clouds } from './Clouds';
import { CameraRig } from './CameraRig';
import { CongestionPillars } from './CongestionPillars';
import { CorridorArcs } from './CorridorArcs';
import { FrameDriver } from './frame';
import { GlobeBoundary, GlobeHealthProbe, GlobeNotice } from './GlobeHealth';
import { GlobeShadowDriver } from './GlobeShadow';
import { GlobeCore, Graticule, LandDots } from './LandDots';
import { PerfProbe } from './PerfProbe';
import { PERF } from './perfFlag';
import { PlaceLabels } from './PlaceLabels';
import { PortDioramas } from './PortDioramas';
import { VectorLines } from './VectorLines';
import { RoutePicker } from './RoutePicker';
import { RouteProbe } from './RouteProbe';
import { ShipmentMarkers } from './ShipmentMarkers';
import { SiteAnchors } from './SiteAnchors';
import { LiveAnchors } from './LiveAnchors';
import { SonarField } from './SonarField';
import { GlobePost, SpaceBackdrop } from './SpaceStage';
import { Stars } from './Stars';
import { StudioLights, ViewOffset } from './Studio';
import { UlipPulse } from './UlipPulse';

/** Phones and small screens skip bloom (and take the lighter texture set). */
const SMALL_SCREEN = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 700;

/**
 * The globe stage, in one of two looks (lib/stage.ts):
 *
 * - Dark orbital (default): NASA day/night Earth, clouds, a thin scattering atmosphere,
 *   stars on a deep-space backdrop, selective bloom and a light vignette.
 * - Classic (`?globe=classic`): the porcelain studio globe. The canvas is transparent so
 *   the CSS sweep behind it is the backdrop; no stars, no post-processing.
 *
 * `flat` disables renderer tone mapping on both: arcs, markers and pulses must land on
 * the same hex values as the HUD tokens. The photoreal surface, clouds and atmosphere
 * tone-map themselves in their own shaders.
 */
export function GlobeScene({ active = true }: { active?: boolean }) {
  const twinOpen = useShipment((s) => s.twin === 'open');
  const siteOpen = useShipment((s) => s.site !== null);
  const liveOpen = useShipment((s) => s.live !== null);
  // Off the Control Tower, or under a site twin, the canvas stays mounted (no context
  // loss, no reload flicker on the way back) but stops rendering entirely.
  const running = active && !twinOpen && !siteOpen && !liveOpen;
  // Bumped only by "Reload globe" after a graphics failure; otherwise the canvas is
  // never remounted.
  const [epoch, setEpoch] = useState(0);

  return (
    <>
      <GlobeBoundary resetKey={epoch}>
        <Canvas
          key={epoch}
          shadows="percentage"
          flat
          dpr={[1, 1.75]}
          frameloop={running ? 'always' : 'never'}
          // The browser's default GPU. Asking for the discrete one makes some dual-GPU
          // Windows laptops render on one adapter and composite on the other, which can
          // leave the canvas black.
          gl={{ antialias: true, alpha: true }}
          camera={{ fov: 40, near: 0.002, far: 40, position: [0, 0, 4.6] }}
          onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
          aria-label="3D globe showing the shipment corridor"
        >
          <GlobeHealthProbe />
          <GlobeStage running={running} />
        </Canvas>
      </GlobeBoundary>
      <GlobeNotice onReload={() => setEpoch((n) => n + 1)} />
    </>
  );
}

function GlobeStage({ running }: { running: boolean }) {
  return (
    <>
      <ResumeClock running={running} />
      {PERF && <PerfProbe />}
      <FrameDriver />
      <GlobeShadowDriver />
      <StudioLights />
      <ViewOffset />

      {DARK_STAGE && <SpaceBackdrop />}
      <Suspense fallback={null}>
        {DARK_STAGE && <Stars />}
        <GlobeCore />
        <Graticule />
        <LandDots />
        <VectorLines />
        <PortDioramas />
        {DARK_STAGE ? (
          <>
            <Clouds />
            <AtmosphereScatter />
          </>
        ) : (
          <Atmosphere />
        )}
        <CongestionPillars />
        <CorridorArcs />
        <SonarField />
        <UlipPulse />
        <PlaceLabels />
        {SITE_TWINS && <SiteAnchors />}
        <LiveAnchors />
        <ShipmentMarkers />
        <RouteProbe />
        {/* Last, so it projects labels after everything has moved this frame. */}
        <AnchorProjector />
      </Suspense>

      <CameraRig />
      <RoutePicker />
      {DARK_STAGE && <GlobePost small={SMALL_SCREEN} />}
    </>
  );
}

/**
 * R3F measures each frame's delta from its clock. After a pause that delta would be
 * the whole time away, which would snap a camera flight queued while hidden (say,
 * from "Track on 3D Globe") straight to its end. Restarting the delta on resume
 * lets the flight play out on screen.
 */
function ResumeClock({ running }: { running: boolean }) {
  const clock = useThree((s) => s.clock);
  useLayoutEffect(() => {
    if (running) clock.getDelta();
  }, [running, clock]);
  return null;
}
