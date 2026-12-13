/**
 * Just enough markdown for the model's answers: paragraphs, **bold**, *italic*, `code`,
 * bullet and numbered lists, headings and pipe tables. Built from React elements, never
 * innerHTML, so whatever the model writes cannot inject markup. Tolerates a half-streamed
 * table or list.
 */
import { Fragment, type ReactNode } from 'react';
import clsx from 'clsx';

function inline(text: string, key = 0): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = key;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(<strong key={i++} className="font-semibold text-ink">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={i++} className="num rounded bg-slate-900/[0.06] px-1 py-px text-[0.92em]">{tok.slice(1, -1)}</code>);
    else out.push(<em key={i++}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isRow = (l: string) => /^\s*\|.*\|?\s*$/.test(l) && l.includes('|');
const isRule = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const numeric = (c: string) => /^[−+-]?[$€£₹]?\s?[\d,.]+\s?(%|kg|t|d|h|m)?$/.test(c.replace(/\*\*/g, ''));

export function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (isRow(line) && (isRule(lines[i + 1] ?? '') || isRow(lines[i + 1] ?? ''))) {
      const head = cells(line);
      i++;
      if (isRule(lines[i] ?? '')) i++;
      const rows: string[][] = [];
      while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]));
      blocks.push(
        <div key={k++} className="my-2 overflow-x-auto rounded-lg shadow-[inset_0_0_0_1px_var(--color-hairline)]">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="bg-slate-900/[0.035]">
                {head.map((h, j) => (
                  <th key={j} className="px-2.5 py-1.5 text-left text-[10.5px] font-semibold tracking-wide text-subtle uppercase">{inline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-t border-hairline">
                  {head.map((_, j) => (
                    <td key={j} className={clsx('px-2.5 py-1.5 align-top text-ink', numeric(r[j] ?? '') && 'num text-right whitespace-nowrap')}>{inline(r[j] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      blocks.push(<div key={k++} className="mt-2.5 mb-1 text-[12.5px] font-semibold text-ink">{inline(h[2])}</div>);
      i++;
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        let item = lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, '');
        i++;
        // A wrapped continuation line belongs to the item.
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) item += ` ${lines[i++].trim()}`;
        items.push(item);
      }
      const L = ordered ? 'ol' : 'ul';
      blocks.push(
        <L key={k++} className={clsx('my-1.5 space-y-1 pl-4', ordered ? 'list-decimal' : 'list-disc', 'marker:text-subtle')}>
          {items.map((it, j) => (
            <li key={j} className="pl-0.5">{inline(it)}</li>
          ))}
        </L>,
      );
      continue;
    }
    const para: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !isRow(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+|^#{1,4}\s/.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={k++} className="my-1.5">{inline(para.join(' '))}</p>);
  }
  return <div className={clsx('text-[13px] leading-relaxed text-ink [&>*:first-child]:mt-0', className)}>{blocks.map((b, j) => <Fragment key={j}>{b}</Fragment>)}</div>;
}
