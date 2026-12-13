/**
 * The browser's side of the local model: ask the app server which Ollama model is
 * ready, warm it, and stream an answer. The browser never talks to Ollama directly and
 * never sends more than the seat's scoped facts.
 */
export interface ModelHealth {
  ok: boolean;
  model?: string;
  trained?: boolean;
  reason?: string;
  message?: string;
}

export async function checkModel(): Promise<ModelHealth> {
  try {
    const r = await fetch('/api/assistant/health', { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return { ok: false, reason: 'no_server', message: 'The assistant route is not available on this server.' };
    return (await r.json()) as ModelHealth;
  } catch {
    return { ok: false, reason: 'no_server', message: 'The assistant route is not available on this server.' };
  }
}

export function warmModel() {
  fetch('/api/assistant/warm', { method: 'POST' }).catch(() => {});
}

export interface AskInput {
  question: string;
  seat: string;
  facts: string;
  withheld: string;
  draft: string;
  history: { q: string; a: string }[];
}

export interface StreamEvents {
  onStart?: (model: string, trained: boolean) => void;
  onToken: (t: string) => void;
  onDone: (info: { ms: number; tokens: number; tps: number }) => void;
  onError: (why: string) => void;
}

/** Streams the model's answer; returns a function that stops it. */
export function streamAnswer(input: AskInput, ev: StreamEvents): () => void {
  const ctrl = new AbortController();
  (async () => {
    let r: Response;
    try {
      r = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), signal: ctrl.signal });
    } catch {
      if (!ctrl.signal.aborted) ev.onError('unreachable');
      return;
    }
    if (!r.ok || !r.body) return ev.onError(`http_${r.status}`);
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let finished = false;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const j = JSON.parse(line) as { t?: string; model?: string; trained?: boolean; done?: boolean; ms?: number; tokens?: number; tps?: number; error?: string };
          if (j.model) ev.onStart?.(j.model, !!j.trained);
          if (j.t) ev.onToken(j.t);
          if (j.error) ev.onError(j.error);
          if (j.done) {
            finished = true;
            ev.onDone({ ms: j.ms ?? 0, tokens: j.tokens ?? 0, tps: j.tps ?? 0 });
          }
        }
      }
      if (!finished && !ctrl.signal.aborted) ev.onError('cut_off');
    } catch {
      if (!ctrl.signal.aborted) ev.onError('interrupted');
    }
  })();
  return () => ctrl.abort();
}
