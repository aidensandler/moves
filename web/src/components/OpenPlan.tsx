import { useState } from 'react';
import type { Scenario } from '../types';
import { scenarioFromHandyRides } from '../handyrides';
/** Load your own HandyRides export: the VOP_LONG.csv (required) and the BoB CSV it was built from (optional, adds request times). */
export default function OpenPlan({ onLoad }: { onLoad: (s: Scenario, name: string) => void }) {
  const [vop, setVop] = useState<File | null>(null); const [bob, setBob] = useState<File | null>(null);
  const [seats, setSeats] = useState(4); const [mph, setMph] = useState(20); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!vop) return; setBusy(true); setErr('');
    try {
      const name = vop.name.replace(/_VOP_LONG\.csv$/i, '').replace(/\.csv$/i, '');
      const sc = scenarioFromHandyRides(await vop.text(), bob ? await bob.text() : null, { name, capacity: seats, mph });
      onLoad(sc, name);
    } catch (e) { setErr(String((e as Error).message || e)); } finally { setBusy(false); }
  };
  return (
    <details className="panel">
      <summary>Open a HandyRides plan</summary>
      <p className="muted">In HandyRides, run Search Fleet Size + Draw, then Export VOP_LONG.csv.</p>
      <label className="row">VOP_LONG.csv<input type="file" accept=".csv" onChange={e => setVop(e.target.files?.[0] ?? null)} /></label>
      <label className="row">BoB CSV (optional)<input type="file" accept=".csv" onChange={e => setBob(e.target.files?.[0] ?? null)} /></label>
      <label className="row">Seats per car<input type="number" min={1} max={12} value={seats} onChange={e => setSeats(+e.target.value)} /></label>
      <label className="row">Speed (mph)<input type="number" min={5} max={40} value={mph} onChange={e => setMph(+e.target.value)} /></label>
      <div className="buttons"><button className="primary" disabled={!vop || busy} onClick={go}>{busy ? 'Reading…' : 'Show plan'}</button></div>
      {err && <p className="err">{err}</p>}
    </details>
  );
}
