import { useMemo } from 'react';
import type { Scenario } from '../types';
import { Fleet, miles } from '../fleet';
import Flap from './Flap';

/** Station-style board of the next pickups across the whole fleet, flipping as the clock runs. */
export default function Departures({ sc, fleet, t, version, onSelect }: { sc: Scenario; fleet: Fleet; t: number; version: number; onSelect: (v: number) => void }) {
  const T = sc.trips; const src = sc.meta.source ?? 'synthetic';
  // every pickup in the day, sorted once per scenario (and after a ride is added)
  const all = useMemo(() => {
    const out: { t: number; v: number; r: number }[] = [];
    for (let v = 0; v < fleet.n; v++) for (const [r, x] of fleet.riderInfo(v)) out.push({ t: x.pickT, v, r });
    return out.sort((a, b) => a.t - b.t);
  }, [fleet, version]);
  const rows = useMemo(() => {
    let lo = 0, hi = all.length; while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].t < t) lo = m + 1; else hi = m; }
    const groups: { t: number; v: number; rs: number[] }[] = [];
    for (let k = lo; k < all.length && groups.length < 6; k++) {
      const e = all[k]; const g = groups.find(x => x.v === e.v && Math.abs(x.t - e.t) < 90);
      if (g) g.rs.push(e.r); else groups.push({ t: e.t, v: e.v, rs: [e.r] });
    }
    return groups;
  }, [all, Math.floor(t / 30)]);
  const dest = (r: number) => {
    if (T.tier[r] === 9) return 'YOUR RIDE';
    if (src === 'report' && T.d[r]) return T.d[r];
    if (src === 'synthetic') return T.d[r] === 'W' && T.school[r] ? T.school[r].replace(/ \(synthetic site\)| - Public/g, '').replace(/ School District| SD/g, '') : T.d[r] === 'H' ? 'Home' : 'Activity';
    const x = isNaN(T.olat[r]) ? null : miles(T.olat[r], T.olon[r], T.dlat[r], T.dlon[r]);
    return x === null ? 'Kiosk' : `${x.toFixed(1)} mi`;   // HandyRides books have no place names: show the trip length
  };
  const hm = (s: number) => { const h = Math.floor(s / 3600) % 24, m = Math.floor((s % 3600) / 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
  return (
    <details className="panel board-panel" open>
      <summary>Next departures</summary>
      <div className="board" role="table" aria-label="Next pickups across the fleet">
        <div className="board-head" role="row"><span>Time</span><span>Car</span><span>On</span><span>{src === 'handyrides' ? 'Trip' : 'To'}</span></div>
        {rows.length ? rows.map((g, i) => (
          <button key={i} className="board-row" role="row" onClick={() => onSelect(g.v)} title={`Show car ${g.v + 1}`}>
            <Flap text={hm(g.t)} len={5} size="s" /><Flap text={String(g.v + 1).padStart(4)} len={4} size="s" /><span className="on"><Flap text={String(g.rs.length)} len={1} size="s" /></span><Flap text={dest(g.rs[0])} len={8} size="s" />
          </button>)) : <p className="muted">No more pickups today.</p>}
      </div>
    </details>
  );
}
