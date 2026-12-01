'use client';
import { useEffect, useState } from 'react';
import { Loading } from './Board';

type Step = { name: string; kind: 'script' | 'decision' | 'agent'; does: string; model?: string };
type G = { id: string; title: string; job: string; steps: Step[]; costPerRun?: number | null; runs?: number | null };
type Data = { available: boolean; graphs?: G[]; note?: string };

const KIND: Record<Step['kind'], { label: string; model: string; cls: string }> = {
  script: { label: 'Script', model: 'no model, plain code, free', cls: 'k-script' },
  decision: { label: 'Decision', model: 'Jev', cls: 'k-decision' },
  agent: { label: 'Agent', model: 'LLM', cls: 'k-agent' },
};
const money = (n: number | null | undefined) => (typeof n === 'number' ? (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`) : 'not recorded');

export function GraphSharding() {
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => { fetch('/api/graphs').then((r) => r.json()).then(setD, () => setD({ available: false })); }, []);
  if (!d) return <Loading text="Loading the graphs" />;
  if (!d.available || !d.graphs) return <p className="dim">The graphs have not been published yet.</p>;
  return (
    <div className="graphs">
      {d.graphs.map((g) => {
        const n = { script: 0, decision: 0, agent: 0 };
        for (const s of g.steps) n[s.kind]++;
        return (
          <section className="gcard" key={g.id}>
            <div className="ghead">
              <div>
                <div className="eyebrow">{g.title}</div>
                <p className="lede" style={{ margin: '10px 0 0' }}>{g.job}</p>
              </div>
              <div className="gmeta mono small">
                <span>{g.id}</span>
                <span>{n.script} script · {n.decision} decision · {n.agent} agent</span>
                <span>{money(g.costPerRun)} per run{g.runs ? ` over ${g.runs} runs` : ''}</span>
              </div>
            </div>
            <ol className="gsteps">
              {g.steps.map((s, i) => (
                <li key={s.name} className={`gstep ${KIND[s.kind].cls}`}>
                  <span className="gnum mono">{String(i + 1).padStart(2, '0')}</span>
                  <span className="gkind mono">{KIND[s.kind].label}</span>
                  <span className="gname mono">{s.name}</span>
                  <span className="gdoes small">{s.does}</span>
                  <span className="gmodel mono tiny">{s.model ?? KIND[s.kind].model}</span>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
      {d.note && <p className="small dim" style={{ maxWidth: '76ch' }}>{d.note}</p>}
    </div>
  );
}
