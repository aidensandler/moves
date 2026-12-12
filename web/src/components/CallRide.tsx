import { useState } from 'react';
import type { Scenario } from '../types';
import { Fleet, fmtTime } from '../fleet';
import { dispatchRide } from '../dispatch';
import type { RideLog } from '../App';
export interface PickMode { mode: 'none' | 'origin' | 'dest' | 'ready'; origin?: [number, number]; dest?: [number, number] }
interface P { sc: Scenario; fleet: Fleet; t: number; pick: PickMode; setPick: (p: PickMode) => void; onResult: (l: RideLog) => void; log: RideLog[] }
export default function CallRide({ sc, fleet, t, pick, setPick, onResult, log }: P) {
  const [who, setWho] = useState<'child' | 'adult' | 'senior'>('adult'); const [party, setParty] = useState(1); const [female, setFemale] = useState(true);
  const rep = sc.meta.source === 'report';
  const age = rep ? -1 : who === 'child' ? 12 : who === 'senior' ? 72 : 35;
  const step = pick.mode === 'none' ? 'Choose where to be picked up.' : pick.mode === 'origin' ? 'Click the map at your pickup point.' : pick.mode === 'dest' ? 'Now click your drop-off point.' : 'Ready to request.';
  const request = () => {
    if (!pick.origin || !pick.dest) return;
    const r = dispatchRide(fleet, sc, { olat: pick.origin[0], olon: pick.origin[1], dlat: pick.dest[0], dlon: pick.dest[1], party, riderAge: age, female, t });
    onResult(r.ok ? { t, ok: true, vehicle: r.vehicle, text: `Car ${r.vehicle! + 1} picks you up at ${fmtTime(r.pickup!)} and drops you off at ${fmtTime(r.dropoff!)}.` }
                  : { t, ok: false, text: r.reason! });
    setPick({ mode: 'none' });
  };
  return (
    <section className="panel">
      <h2>Call a ride</h2>
      {!rep && <label className="row">Rider<select value={who} onChange={e => setWho(e.target.value as typeof who)}><option value="adult">Adult</option><option value="child">Child (rides with children only)</option><option value="senior">Senior</option></select></label>}
      {!rep && <label className="row">Gender<select value={female ? 'f' : 'm'} onChange={e => setFemale(e.target.value === 'f')}><option value="f">Female</option><option value="m">Male</option></select></label>}
      <label className="row">Party size<input type="number" min={1} max={sc.meta.params.capacity} value={party} onChange={e => setParty(+e.target.value)} /></label>
      <p className="step">{step}</p>
      <div className="buttons">
        {pick.mode !== 'ready' ? <button onClick={() => setPick({ mode: 'origin' })}>Set pickup and drop-off</button>
          : <button className="primary" onClick={request}>Request ride at {fmtTime(t)}</button>}
        {pick.mode !== 'none' && <button className="ghost" onClick={() => setPick({ mode: 'none' })}>Cancel</button>}
      </div>
      {log.length > 0 && <ul className="log">{log.slice(0, 4).map((l, i) => <li key={i} className={l.ok ? 'ok' : 'no'}>{fmtTime(l.t)}: {l.text}</li>)}</ul>}
    </section>
  );
}
