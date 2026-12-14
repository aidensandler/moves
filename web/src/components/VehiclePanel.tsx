import type { Scenario } from '../types';
import { TIER } from '../types';
import { Fleet, fmtTime, miles } from '../fleet';
import { currentPlan, inconvenience } from '../plan';
import Flap from './Flap';

const PURPOSE: Record<string, string> = { H: 'Home', W: 'School / work', O: 'Activity' };
interface P { sc: Scenario; fleet: Fleet; v: number; t: number; onClose: () => void; follow: boolean; setFollow: (b: boolean) => void }

export default function VehiclePanel({ sc, fleet, v, t, onClose, follow, setFollow }: P) {
  const T = sc.trips; const src = sc.meta.source ?? 'synthetic'; const demo = src === 'synthetic'; const cap = sc.meta.params.capacity;
  const s = fleet.at(t)[v]; const plan = currentPlan(fleet, v, t); const info = fleet.riderInfo(v);
  const onboard = plan.onboard; const next = plan.stops[0];
  const waiting = plan.stops.flatMap(st => st.pick.map(r => ({ r, t: st.t }))).slice(0, 6);
  const served = [...info.values()].filter(x => x.pickT <= t).length;
  const legs = fleet.byVeh[v];
  const mi = (k: number) => legs.filter(l => l[7] === k && l[1] <= t).reduce((a, l) => {
    const f = Math.min(1, (t - l[1]) / Math.max(l[2] - l[1], 1)); return a + miles(l[3], l[4], l[3] + (l[5] - l[3]) * f, l[4] + (l[6] - l[4]) * f);
  }, 0);
  const scores = [...info.keys()].map(r => inconvenience(sc, fleet, v, r)?.score).filter((x): x is number => x !== undefined && x !== null);
  const status = onboard.length ? `Carrying ${onboard.length} rider${onboard.length > 1 ? 's' : ''}` : s.moving ? 'Driving to a pickup' : next ? 'Waiting for next pickup' : 'Done for the day';
  const place = (r: number, end: 'o' | 'd') => {
    const lat = end === 'o' ? T.olat[r] : T.dlat[r], lon = end === 'o' ? T.olon[r] : T.dlon[r];
    const name = T.tier[r] === 9 ? (end === 'o' ? 'Your pickup' : 'Your drop-off') : src === 'report' ? (end === 'o' ? T.o[r] : T.d[r]) : demo && T.tier[r] !== 9 ? (PURPOSE[end === 'o' ? T.o[r] : T.d[r]] ?? '') + ((end === 'd' ? T.d[r] : T.o[r]) === 'W' && T.school[r] ? `: ${T.school[r].replace(' (synthetic site)', '')}` : '') : '';
    return <>{name || 'Kiosk'}<div className="loc">{isNaN(lat) ? '' : `${lat.toFixed(4)}, ${lon.toFixed(4)}`}</div></>;
  };
  const inc = (r: number) => {
    const x = inconvenience(sc, fleet, v, r); if (!x) return '–';
    const p = Math.max(0, Math.round(x.score * 100)); const cls = p <= 10 ? 'good' : p <= 30 ? 'warn' : 'bad';
    return <span className={`chip ${cls}`} title={`On board ${Math.round(x.ride / 60)} min vs ${Math.round(x.direct / 60)} min direct`}>+{p}%</span>;
  };
  const wait = (r: number) => (T.req[r] >= 0 && info.get(r) ? `${Math.max(0, Math.round((info.get(r)!.pickT - T.req[r]) / 60))} min` : '–');
  const person = (r: number) => <><b>{T.name[r]}</b>{demo ? <div className="loc">{T.age[r] >= 0 ? `${T.age[r]}, ${T.female[r] ? 'female' : 'male'}` : ''}{T.tier[r] ? `${T.age[r] >= 0 ? ', ' : ''}${TIER[T.tier[r]].toLowerCase()}` : ''}</div>
    : src === 'report' && T.pav?.[r] !== undefined && T.pav[r] >= 0 ? <div className="loc">P(AV) {T.pav[r].toFixed(2)}</div> : null}</>;
  return (
    <aside className="vehicle" aria-label={`Car ${v + 1}`}>
      <header><h2><Flap text={`Car ${v + 1}`} size="l" /></h2><button onClick={onClose} aria-label="Close">×</button></header>
      <div className="chips"><span className="chip">{status}</span><label className="toggle"><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} />Follow on map</label></div>
      <div className="kpis3">
        <div><b>{onboard.length} / {cap}</b><span>seats taken</span></div>
        <div><b>{next ? fmtTime(next.t) : '–'}</b><span>next stop{next ? ` (${next.drop.length ? `${next.drop.length} off` : ''}${next.drop.length && next.pick.length ? ', ' : ''}${next.pick.length ? `${next.pick.length} on` : ''})` : ''}</span></div>
        <div><b>{served}</b><span>riders so far today</span></div>
      </div>
      <h3>On board</h3>
      {onboard.length ? (
        <table><thead><tr><th>Rider</th><th>From</th><th>To</th><th className="num">Picked up</th><th className="num">Drop-off</th><th className="num">Wait</th><th className="num">Detour</th></tr></thead><tbody>
          {onboard.map(r => <tr key={r}><td>{person(r)}</td><td>{place(r, 'o')}</td><td>{place(r, 'd')}</td><td className="num">{fmtTime(info.get(r)!.pickT)}</td>
            <td className="num">{fmtTime(info.get(r)!.dropT)}</td><td className="num">{wait(r)}</td><td className="num">{inc(r)}</td></tr>)}
        </tbody></table>) : <p className="muted">Nobody on board right now.</p>}
      {waiting.length > 0 && <><h3>Picking up next</h3>
        <table><thead><tr><th>Rider</th><th>From</th><th>To</th><th className="num">Pickup</th><th className="num">Detour</th></tr></thead><tbody>
          {waiting.map(({ r, t: pt }) => <tr key={r}><td>{person(r)}</td><td>{place(r, 'o')}</td><td>{place(r, 'd')}</td><td className="num">{fmtTime(pt)}</td><td className="num">{inc(r)}</td></tr>)}
        </tbody></table></>}
      <h3>Today so far</h3>
      <p className="muted">{mi(1).toFixed(1)} miles with riders, {mi(0).toFixed(1)} miles empty. Average detour of this car's riders: +{scores.length ? Math.round(100 * scores.reduce((a, b) => a + b, 0) / scores.length) : 0}%.
        The map shows the remaining route with numbered stops (yellow pick up, white drop off).</p>
      <p className="muted">Detour = time on board compared with driving straight there; wait = pickup time minus requested time.</p>
    </aside>
  );
}
