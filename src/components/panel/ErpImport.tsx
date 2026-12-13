import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, FileSpreadsheet, Upload } from 'lucide-react';
import clsx from 'clsx';

import { formatMoney, INR_PER, type Currency } from '@/lib/money';
import { judgeRow, type OrderRow, type RowAction } from '@/lib/validate';
import { useCollab, usePersona, type ImportedOrder } from '@/store/collab';
import { useShipment } from '@/store/shipment';
import { LampDot } from './RoutePanel';
import { Plate } from './kit';

/* --- Spreadsheet import -------------------------------------------------------------------- */

/** In the order's own currency; a code we do not know is shown as written. */
const priced = (v: number, c: string) => (c in INR_PER ? formatMoney(v, c as Currency) : `${c} ${v.toLocaleString('en-IN')}`);

type Field = keyof Pick<ImportedOrder, 'po' | 'buyer' | 'product' | 'hs' | 'qty' | 'weightKg' | 'value' | 'currency' | 'destination' | 'readyDate' | 'container'>;
const FIELDS: { id: Field; label: string; hints: string[]; num?: boolean }[] = [
  { id: 'po', label: 'Order number', hints: ['po', 'order', 'so', 'ref'] },
  { id: 'buyer', label: 'Buyer', hints: ['buyer', 'customer', 'consignee', 'party'] },
  { id: 'product', label: 'Product', hints: ['product', 'item', 'description', 'goods'] },
  { id: 'hs', label: 'HS code', hints: ['hs', 'hsn', 'tariff'] },
  { id: 'qty', label: 'Quantity', hints: ['qty', 'quantity', 'units', 'pcs'], num: true },
  { id: 'weightKg', label: 'Gross weight, kg', hints: ['weight', 'kg', 'gross'], num: true },
  { id: 'value', label: 'Value', hints: ['value', 'amount', 'total', 'price'], num: true },
  { id: 'currency', label: 'Currency', hints: ['currency', 'ccy', 'cur'] },
  { id: 'destination', label: 'Destination', hints: ['destination', 'port', 'pod', 'to', 'country'] },
  { id: 'readyDate', label: 'Ready date', hints: ['ready', 'date', 'etd', 'dispatch'] },
  { id: 'container', label: 'Container', hints: ['container', 'cntr', 'box'] },
];

const ACTION: Record<RowAction, { label: string; tone: string }> = {
  add: { label: 'Add', tone: 'text-[var(--color-emerald)]' },
  update: { label: 'Update', tone: 'text-[var(--lever)]' },
  unchanged: { label: 'Already in', tone: 'text-subtle' },
  reject: { label: 'Reject', tone: 'text-[var(--color-crimson)]' },
};

const STEPS = ['Upload', 'Map columns', 'Validate', 'Preview', 'Commit'];

function Steps({ at }: { at: number }) {
  return (
    <ol className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-[12px]" aria-label="Import steps">
      {STEPS.map((s, i) => (
        <li key={s} className={clsx('flex items-center gap-1.5', i <= at ? 'font-semibold text-ink' : 'text-subtle')} aria-current={i === at ? 'step' : undefined}>
          <span className={clsx('num grid h-5 w-5 place-items-center rounded-full text-[10.5px]', i < at ? 'bg-[var(--color-emerald)] text-white' : i === at ? 'bg-ink text-white' : 'bg-[rgb(28_35_33/0.08)]')}>{i < at ? <Check size={11} /> : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

const SAMPLE = `Sales Order,Customer,Item Description,HSN,Qty,Gross Wt (kg),Invoice Value,Cur,Port of Discharge,Ready By,Container
SO-24-1182,Rhein-Ruhr Antriebstechnik GmbH,Gearbox housing GH-220,8708.40,180,6420,94200,USD,Rotterdam (NLRTM),2027-01-19,OSPU 482190 8
SO-24-1186,Nordhafen Maschinenbau AG,Transmission shaft TS-90,8483.10,420,8150,71850,EUR,Hamburg (DEHAM),2027-01-22,
SO-24-1191,Gulf Hydraulics FZE,Pump flange PF-18,8413.91,900,3310,28600,USD,Jebel Ali (AEJEA),2027-01-17,
SO-24-1194,Midwest Drive Systems Inc,Differential carrier DC-4,8708.50,240,9870,132400,USD,Savannah (USSAV),2027-01-28,
SO-24-1197,Kanto Seiki KK,Brake caliper BC-7,87O8.30,600,4100,51800,USD,Yokohama (JPYOK),2027-02-03,
SO-24-1199,Rhein-Ruhr Antriebstechnik GmbH,Gearbox housing GH-240,8708.40,120,4380,63100,USD,Rotterdam (NLRTM),2027-02-05,OSPU 482190 3`;

/** RFC-4180-ish: quoted fields, embedded commas and doubled quotes. Tabs work too. */
function parseCsv(text: string): string[][] {
  const delim = text.split('\n')[0].includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c)) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c)) rows.push(row);
  return rows;
}

function guess(headers: string[]): Record<Field, number> {
  const used = new Set<number>();
  const out = {} as Record<Field, number>;
  for (const f of FIELDS) {
    const i = headers.findIndex((h, idx) => !used.has(idx) && f.hints.some((k) => h.toLowerCase().includes(k)));
    out[f.id] = i;
    if (i >= 0) used.add(i);
  }
  return out;
}

export function SpreadsheetImport() {
  const persona = usePersona();
  const importOrders = useCollab((s) => s.importOrders);
  const orders = useCollab((s) => s.orders);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; rows: string[][] } | null>(null);
  const [map, setMap] = useState<Record<Field, number> | null>(null);

  const load = (name: string, text: string) => {
    const rows = parseCsv(text);
    if (rows.length < 2) return;
    setFile({ name, rows });
    setMap(guess(rows[0]));
  };

  const preview = useMemo(() => {
    if (!file || !map) return [];
    const today = new Date().toISOString().slice(0, 10);
    const existing = new Map<string, OrderRow>(orders.map((o) => [o.po, o]));
    return file.rows.slice(1).map((r) => {
      const get = (f: Field) => (map[f] >= 0 ? r[map[f]] ?? '' : '');
      const num = (f: Field) => Number(get(f).replace(/[^0-9.]/g, '')) || 0;
      const row = { po: get('po'), buyer: get('buyer'), product: get('product'), hs: get('hs'), qty: num('qty'), weightKg: num('weightKg'), value: num('value'), currency: get('currency') || 'USD', destination: get('destination'), readyDate: get('readyDate'), container: get('container') || undefined, source: file.name };
      return { row, verdict: judgeRow(row, existing, today) };
    });
  }, [file, map, orders]);

  if (persona?.role !== 'exporter')
    return (
      <Plate title="Order import" meta="Exporters bring their orders in from a spreadsheet or their ERP.">
        <p className="text-[13px] text-muted">Switch to the exporter’s seat to import orders.</p>
      </Plate>
    );

  const ok = preview.filter((p) => p.verdict.action === 'add' || p.verdict.action === 'update');
  const count = (a: RowAction) => preview.filter((p) => p.verdict.action === a).length;
  return (
    <div id="import" className="scroll-mt-6">
      <Plate
        title="Import orders from a spreadsheet"
        meta="Match your columns once. Each order can then become a freight request."
        action={
          <button onClick={() => load('sample-sales-orders.csv', SAMPLE)} className="key-btn !h-8 !text-[12px]">
            <FileSpreadsheet size={13} /> Load the sample file
          </button>
        }
      >
        <Steps at={!file ? 0 : 3} />
        {!file ? (
          <button onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void f.text().then((t) => load(f.name, t));
            }}
            className="well flex w-full items-center gap-4 px-5 py-5 text-left transition-colors hover:bg-white">
            <Upload size={22} className="text-ink" />
            <span>
              <span className="block text-[13.5px] font-semibold text-ink">Choose or drop a .csv or .tsv file</span>
              <span className="mt-0.5 block text-[12.5px] text-muted">It is read in this browser and never uploaded.</span>
            </span>
          </button>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13px] text-muted">
                <span className="font-semibold text-ink">{file.name}</span> · {file.rows.length - 1} rows · {file.rows[0].length} columns
              </div>
              <button onClick={() => (setFile(null), setMap(null))} className="text-[12px] font-semibold text-muted hover:text-ink">
                Choose another file
              </button>
            </div>
            <h3 className="mt-4 mb-2 text-[13.5px] font-semibold text-ink">Match columns</h3>
            <div className="grid grid-cols-5 gap-2.5 max-xl:grid-cols-3 max-md:grid-cols-2">
              {FIELDS.map((f) => (
                <label key={f.id} className="block min-w-0">
                  <span className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--color-ink-2)]">
                    <LampDot state={map![f.id] >= 0 ? 'green' : 'off'} /> {f.label}
                  </span>
                  <select className="field !h-9 !text-[12.5px]" value={map![f.id]} onChange={(e) => setMap({ ...map!, [f.id]: Number(e.target.value) })}>
                    <option value={-1}>Not in file</option>
                    {file.rows[0].map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <h3 className="mt-5 mb-2 text-[13.5px] font-semibold text-ink">Check the rows</h3>
            <div className="well overflow-x-auto">
              <table className="w-full min-w-[760px] text-[12.5px]">
                <thead>
                  <tr className="text-left">
                    {['Action', 'Order', 'Buyer', 'Product', 'HS', 'Weight', 'Value', 'Destination', 'Ready', 'Checks'].map((h) => (
                      <th key={h} className="border-b border-[var(--color-hairline)] px-3 py-2 text-[12px] font-medium text-muted">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.map(({ row, verdict }, i) => (
                    <tr key={i} className="border-b border-[var(--color-hairline)] align-top last:border-0" data-action={verdict.action}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={clsx('flex items-center gap-1.5 font-semibold', ACTION[verdict.action].tone)}>
                          <LampDot state={verdict.action === 'reject' ? 'red' : verdict.issues.length ? 'lever' : 'green'} /> {ACTION[verdict.action].label}
                        </span>
                      </td>
                      <td className="num px-3 py-2 font-semibold text-ink">{row.po || '·'}</td>
                      <td className="max-w-[180px] truncate px-3 py-2">{row.buyer}</td>
                      <td className="max-w-[180px] truncate px-3 py-2">{row.product}</td>
                      <td className="num px-3 py-2">{row.hs}</td>
                      <td className="num px-3 py-2 text-right">{row.weightKg.toLocaleString('en-IN')}</td>
                      <td className="num px-3 py-2 text-right">
                        {priced(row.value, row.currency)}
                      </td>
                      <td className="px-3 py-2">{row.destination}</td>
                      <td className="num px-3 py-2">{row.readyDate}</td>
                      <td className="min-w-[220px] px-3 py-2 text-[11.5px]">
                        {verdict.issues.length === 0 ? (
                          <span className="text-[var(--color-emerald)]">Passes: HS, UN/LOCODE{row.container ? ", ISO 6346" : ""} and date</span>
                        ) : (
                          <ul className="space-y-0.5">
                            {verdict.issues.map((x, k) => (
                              <li key={k} className={x.level === 'error' ? 'text-[var(--color-crimson)]' : 'text-[var(--color-ink-2)]'}>
                                {x.level === 'error' ? '✕ ' : '! '}
                                {x.text}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12.5px] text-muted">
                {count('add')} to add · {count('update')} to update · {count('unchanged')} already in · {count('reject')} rejected with reasons. Re-importing the same file changes nothing.
              </span>
              <button
                disabled={!ok.length}
                onClick={() => {
                  importOrders(ok.map((p) => p.row));
                  setFile(null);
                  setMap(null);
                }}
                className="lever-btn"
              >
                Commit {ok.length} order{ok.length === 1 ? '' : 's'} <ArrowRight size={15} />
              </button>
            </div>
          </div>
        )}
        <input
          ref={input}
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then((t) => load(f.name, t));
            e.target.value = '';
          }}
        />
        {orders.length > 0 && <ImportedOrders />}
      </Plate>
    </div>
  );
}

function ImportedOrders() {
  const orders = useCollab((s) => s.orders);
  const createRequest = useCollab((s) => s.createRequest);
  const markRequested = useCollab((s) => s.markOrderRequested);
  const setView = useShipment((s) => s.setView);
  return (
    <div className="mt-6 border-t border-[var(--color-hairline)] pt-5">
      <h3 className="mb-2 text-[13.5px] font-semibold text-ink">Imported orders</h3>
      <ul className="divide-y divide-[var(--color-hairline)]">
        <AnimatePresence initial={false}>
          {orders.map((o) => (
            <motion.li key={o.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
              <LampDot state={o.requested ? 'green' : 'lever'} />
              <span className="num w-[96px] text-[12.5px] font-semibold text-ink">{o.po}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--color-ink-2)]">
                {o.product} → {o.destination}
              </span>
              <span className="num text-[12px] text-muted">
                {(o.weightKg / 1000).toFixed(2)} t · {priced(o.value, o.currency)}
              </span>
              {o.requested ? (
                <span className="flex items-center gap-1 text-[12px] font-semibold text-[var(--color-emerald)]">
                  <Check size={13} /> Freight requested
                </span>
              ) : (
                <button
                  onClick={() => {
                    createRequest({ service: 'ocean_freight', from: 'Nhava Sheva (INNSA)', to: o.destination, cargo: `${o.product}, ${o.qty} units`, shipmentRef: o.po, weightT: Math.round(o.weightKg / 10) / 100, readyDate: o.readyDate, notes: `Imported from ${o.source}. HS ${o.hs}.`, invited: [], seats: ['forwarder'] });
                    markRequested(o.id);
                    setView('requests');
                  }}
                  className="key-btn !h-8 !text-[12px]"
                >
                  Request freight <ArrowRight size={13} />
                </button>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
