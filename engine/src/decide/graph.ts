/**
 * SERV Graph Sharding: the decision and the sweep each run as a graph of script, decision (Jev) and agent steps.
 * A graph is called like a model: its gr_ id goes where the model name goes, the run input goes in `instructions`.
 */
import { SERV_URL } from './llm.js';
import { buildPack, type PackInput } from './evidence.js';
import type { ClockState, ModelDecision } from './policy.js';
import type { Break, GuardedMarket, Flag } from './sweep.js';

export const DECIDE_GRAPH = process.env.SERV_DECIDE_GRAPH ?? '';
export const SWEEP_GRAPH = process.env.SERV_SWEEP_GRAPH ?? '';

export interface GraphResult<T> {
  output: T;
  graph: string;
  requestId: string | null;
  ms: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  raw: unknown;
}

/** Retries once on a server side failure (502, 503, 504) or a timeout; anything else is returned as is. */
export async function runGraph<T>(graph: string, input: object, opts: { timeoutMs?: number } = {}): Promise<GraphResult<T>> {
  try {
    return await runGraphOnce<T>(graph, input, opts);
  } catch (e) {
    const msg = String(e instanceof Error ? e.message : e);
    if (!/HTTP 50[234]|abort/i.test(msg)) throw e;
    await new Promise(r => setTimeout(r, 3000));
    return runGraphOnce<T>(graph, input, opts);
  }
}

async function runGraphOnce<T>(graph: string, input: object, opts: { timeoutMs?: number } = {}): Promise<GraphResult<T>> {
  const key = process.env.SERV_API_KEY;
  if (!key) throw new Error('missing SERV_API_KEY');
  if (!graph.startsWith('gr_')) throw new Error('graph id not set');
  const t0 = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 180_000);
  try {
    const r = await fetch(`${SERV_URL}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: graph, instructions: JSON.stringify(input) }),
      signal: ctrl.signal,
    });
    const txt = await r.text();
    if (!r.ok) throw new Error(`graph HTTP ${r.status}: ${txt.slice(0, 300)}`);
    const j = JSON.parse(txt);
    const text: string =
      j.output_text ??
      (j.output ?? [])
        .flatMap((o: any) => o.content ?? [])
        .map((c: any) => c.text ?? '')
        .join('');
    const u = j.usage ?? {};
    return {
      output: JSON.parse(text) as T,
      graph,
      requestId: r.headers.get('x-openserv-request-id'),
      ms: Date.now() - t0,
      inputTokens: u.input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0,
      costUsd: typeof u.cost === 'number' ? u.cost : typeof u.cost_usd === 'number' ? u.cost_usd : null,
      raw: j,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface GraphDecision {
  action: 'STAY' | 'WAIT' | 'LEAVE';
  wait_minutes: number | null;
  target_vault: string | null;
  decided_by: 'rule' | 'judgment';
  rule: string | null;
  reasons: { claim: string; evidence_ids: string[] }[];
  summary: string;
}

/** The decide graph's input: the same facts the evidence pack carries, as structured fields plus cited evidence ids. */
export function decideInput(pack: PackInput, clock: ClockState) {
  const { items } = buildPack(pack);
  const latest = pack.reads[pack.reads.length - 1]!;
  const posts = items.filter(i => i.kind === 'post');
  const related = items.filter(i => i.kind === 'context' && i.source !== 'lifeboat');
  return {
    input: {
      now: pack.now,
      clock: { kind: clock.kind ?? 'gap', opened_at: clock.openedAt ?? pack.clockOpenedAt, related_to: clock.relatedTo ?? [] },
      latest: { ts: latest.ts, oracle_price: latest.oraclePrice, market_price: latest.marketPrice, utilization: latest.utilization, exposure_usd: latest.exposureUsd },
      reads: pack.reads.slice(0, -1).map(r => ({ ts: r.ts, oracle_price: r.oraclePrice, market_price: r.marketPrice, utilization: r.utilization })),
      curator_unknown: !!pack.curatorUnknown,
      curator_actions: pack.curatorActions.map(a => ({ ts: a.ts, type: a.type, detail: a.detail ?? '' })),
      supply_changes: pack.supplyChanges.map(s => ({ ts: s.ts, token: s.token, delta_pct: s.deltaPct, detail: s.detail })),
      posts: posts.map((p, k) => ({ id: p.id, ts: p.ts ?? pack.now, author: pack.posts[k]?.author ?? '', where: pack.posts[k]?.where ?? '', text: pack.posts[k]?.text.slice(0, 600) ?? p.text })),
      related: related.map(r => ({ id: r.id, ts: r.ts ?? pack.now, text: r.text })),
      candidates: pack.candidates.map(c => ({ address: c.address, name: c.name, apy: c.apy, open_clocks: c.openClocks })),
      evidence: items.map(i => ({ id: i.id, kind: i.kind, text: i.text })),
    },
    items,
  };
}

/** Map the graph's answer onto the shape the clamp already checks. Code still has the last word. */
export function toModelDecision(g: GraphDecision): ModelDecision {
  return {
    action: g.action,
    wait_minutes: g.wait_minutes,
    target_vault: g.target_vault,
    confidence: g.decided_by === 'rule' ? 1 : 0.8,
    reasons: g.reasons,
    summary: g.summary,
  };
}

export async function decideGraph(pack: PackInput, clock: ClockState) {
  const { input, items } = decideInput(pack, clock);
  const r = await runGraph<GraphDecision>(DECIDE_GRAPH, input);
  return { ...r, items, model: toModelDecision(r.output) };
}

export async function sweepGraph(guarded: GuardedMarket[], breaks: Break[], now: number) {
  const input = {
    now,
    breaks: breaks.map(b => ({ market_id: b.marketId, symbol: b.collateralSymbol, name: b.collateralName, address: b.collateralAddress, gap_pct: b.gapPct, since: b.since, where: b.where })),
    guarded: guarded.map(g => ({ market_id: g.marketId, symbol: g.collateralSymbol, name: g.collateralName, address: g.collateralAddress, vault_name: g.vaultName, exposure_usd: g.exposureUsd })),
  };
  const r = await runGraph<{ flags: { market_id: string; related_to: string[]; reason: string }[] }>(SWEEP_GRAPH, input);
  const known = new Set(guarded.map(g => g.marketId.toLowerCase()));
  // One flag per guarded market: the graph can emit a market once per related break, so merge them.
  const byMarket = new Map<string, Flag>();
  for (const f of r.output.flags) {
    const k = f.market_id.toLowerCase();
    if (!known.has(k)) continue;
    const prev = byMarket.get(k);
    if (prev) prev.related_to = [...new Set([...prev.related_to, ...f.related_to])];
    else byMarket.set(k, { marketId: f.market_id, related_to: [...f.related_to], reason: f.reason });
  }
  return { ...r, flags: [...byMarket.values()] };
}
