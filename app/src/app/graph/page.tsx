import { Benchmark } from '@/components/Benchmark';
import { GraphSharding } from '@/components/GraphSharding';

export const metadata = { title: 'Graph Sharding · Lifeboat' };

export default function GraphPage() {
  return (
    <main className="wrap">
      <div className="phead">
        <div className="eyebrow">SERV Graph Sharding</div>
        <h1 className="display" style={{ margin: '14px 0 18px' }}>Every step of the call, out in the open</h1>
        <p className="lede">Lifeboat used to make its stay or leave call in one model prompt. Now it runs as two SERV graphs. Arithmetic runs as code, the call runs on a decision model, and a language model only reads what needs reading. Each run records what every step saw and returned.</p>
      </div>
      <GraphSharding />
      <section className="section" style={{ paddingTop: 48, marginTop: 56 }}>
        <h2 className="display" style={{ fontSize: 'clamp(36px,5vw,64px)', marginBottom: 20 }}>Same calls as a frontier model?</h2>
        <p className="lede" style={{ marginBottom: 24 }}>The decide graph, Dolphin and Claude Opus 5.5 each answered the same real cases: March 22 2026 and Stream positions that had to leave, and live markets that had to stay.</p>
        <Benchmark src="/api/benchmark?set=graph" arms={['dolphin', 'frontier', 'graph']} costs={{ graph: 0.00072 }} />
      </section>
      <div style={{ height: 80 }} />
    </main>
  );
}
