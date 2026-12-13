import { useState } from 'react';

import { AgentRoster } from '@/components/agents/AgentRoster';
import { RecordLedger } from '@/components/agents/RecordLedger';
import { CarbonMap, CbamSheet, LegPlanner, type Shifts } from '@/components/connect/Carbon';
import { Switchboard } from '@/components/connect/Switchboard';
import { DashPage, ShipmentPicker } from '@/components/dash/kit';
import { SpreadsheetImport } from '@/components/panel/ErpImport';
import { FLAGSHIP } from '@/data/shipment';

const NONE = {};

export default function IntegrationsPage() {
  // Greener legs chosen per shipment; the buyer's certificate reads the flagship's.
  const [shifts, setShifts] = useState<Shifts>({});
  return (
    <DashPage view="integrations" subtitle="Where the record gets its facts, and what each shipment emits." actions={<ShipmentPicker />}>
      <Switchboard />
      <div className="mt-5">
        <RecordLedger />
      </div>
      <div className="mt-5">
        <AgentRoster />
      </div>
      <div className="mt-5">
        <SpreadsheetImport />
      </div>
      <div className="mt-5 grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-5 max-[1180px]:grid-cols-1">
        <LegPlanner shifts={shifts} onChange={setShifts} />
        <CbamSheet shifts={shifts[FLAGSHIP] ?? NONE} />
      </div>
      <CarbonMap />
    </DashPage>
  );
}
