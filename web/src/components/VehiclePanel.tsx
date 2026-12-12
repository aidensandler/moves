import type { Scenario } from '../types';
import { TIER } from '../types';
import { Fleet, fmtTime } from '../fleet';
const P: Record<string, string> = { H: 'home', W: 'school or work', O: 'activity' };
export default function VehiclePanel({ sc, fleet, v, t, onClose }: { sc: Scenario; fleet: Fleet; v: number; t: number; onClose: () => void }) {
  const s = fleet.at(t)[v]; const T = sc.trips; const cap = sc.meta.params.capacity; const rep = sc.meta.source === 'report'; const hr = sc.meta.source === 'handyrides';
  const next = fleet.upcoming(v, t, 5); const rides = fleet.byVeh[v].filter(l => l[7] === 1).length;
  const place = (r: number, end: 'o' | 'd') => (rep ? (end === 'o' ? T.o[r] : T.d[r]) || 'unnamed' : P[end === 'o' ? T.o[r] : T.d[r]]);
  return (
    <aside className="vehicle" aria-label={`Car ${v + 1}`}>
      <header><h2>Car {v + 1}</h2><button onClick={onClose} aria-label="Close">×</button></header>
      <p className="occ"><strong>{s.riders.length}</strong> of {cap} seats taken{s.moving ? '' : ', parked'}</p>
      {s.riders.length > 0 ? (
        <table><thead><tr><th>Rider</th>{rep ? <th>P(AV)</th> : hr ? <th>Requested</th> : <><th>Age</th><th>Group</th></>}{!hr && <th>Trip</th>}<th>Drop-off</th></tr></thead><tbody>
          {s.riders.map(r => <tr key={r}><td>{T.name[r]}</td>
            {rep ? <td>{T.tier[r] === 9 ? '–' : T.pav?.[r]?.toFixed(2)}</td> : hr ? <td>{T.req[r] >= 0 ? fmtTime(T.req[r]) : '–'}</td> : <><td>{T.age[r]}</td><td>{TIER[T.tier[r]]}</td></>}
            {!hr && <td>{place(r, 'o')} to {place(r, 'd')}{!rep && T.school[r] && T.d[r] === 'W' ? ` (${T.school[r].replace(' (synthetic site)', '')})` : ''}</td>}
            <td>{T.drop[r] >= 0 ? fmtTime(T.drop[r]) : ''}</td></tr>)}
        </tbody></table>) : <p className="muted">No riders on board right now.</p>}
      <h3>Coming up</h3>
      <ol className="stops">{next.length ? next.map((l, i) => <li key={i}>{fmtTime(l[1])}: {l[7] === 0 ? 'drive empty to next pickup' : `${l[8].length} on board until ${fmtTime(l[2])}`}</li>) : <li>Nothing else scheduled today.</li>}</ol>
      <p className="muted">{rides} loaded legs today.{rep ? ' P(AV) is the MOVES probability that the rider would take an automated vehicle.' : hr ? ' From the HandyRides VOP_LONG export; riders are BoB row numbers.' : ''}</p>
    </aside>
  );
}
