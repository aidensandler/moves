import { useEffect, useState } from 'react';
import type { DataIndex } from '../types';
import { hr153, type HR153 } from '../App';
const STAGE: Record<string, Record<number, string>> = {
  mercer: { 2026: 'Princeton core', 2027: 'Greater Princeton', 2028: 'Route 1 corridor', 2030: 'All of Mercer' },
  montgomery: { 2026: 'Ardmore core', 2027: 'Main Line and King of Prussia', 2028: 'Main Line to Norristown', 2030: 'Southeastern Montgomery' } };
const PLANNED: Record<number, number> = { 2026: 20, 2027: 200, 2028: 500, 2030: 2000 };
/** HandyRides v0.15.3 results from the team deck, next to the app's HandyRides 0.5.3 replays. */
export default function HandyRides153({ city, index }: { city: string; index: DataIndex }) {
  const [runs, setRuns] = useState<HR153[]>([]); useEffect(() => { hr153.then(setRuns); }, []);
  if (!STAGE[city] || !runs.length) return null;
  const n = (x: number | null | undefined) => (x === null || x === undefined ? '–' : x.toLocaleString());
  const old = (y: number) => index.scenarios.find(s => s.source === 'handyrides' && s.city === city && s.year === y)?.fleet;
  return (
    <section>
      <h2>HandyRides v0.15.3 vehicle operating plans</h2>
      <p className="lede">From the team's HandyRides v0.15.3 runs: ride-share groups (0GT, then nGT after sharing), the smallest fleet that serves every group, and its miles.
        The depot is HandyRides' center of mass of trip origins, which the map uses for these scenarios. The 0.5.3 column is the plan the app replays.</p>
      <table className="grid"><thead><tr><th>Stage</th><th>Planned</th><th>Trips</th><th>Rides 0GT → nGT</th><th>Riders per ride</th><th>Vehicles, 0.15.3</th><th>Vehicles, 0.5.3</th><th>Service mi</th><th>Empty mi</th><th>Depot empty mi</th></tr></thead>
        <tbody>{[2026, 2027, 2028, 2030].map(y => { const r = runs.find(x => x.city === city && x.year === y);
          return <tr key={y}><td>{y}: {STAGE[city][y]}</td><td>{n(PLANNED[y])}</td><td>{n(r?.trips)}</td><td>{r ? `${n(r.groups0)} → ${n(r.groups)}` : 'not in deck'}</td><td>{r ? r.avo.toFixed(2) : '–'}</td>
            <td><b>{n(r?.fleet)}</b></td><td>{n(old(y))}</td><td>{n(r?.service)}</td><td>{r ? `${n(r.empty)}${r.exact ? '' : '*'}` : '–'}</td><td>{n(r?.depotEmpty)}</td></tr>; })}</tbody></table>
      <p className="muted">* Best found within HandyRides' time limit, not a proven minimum. Every run serves 100% of groups. The 2027 runs used capacity 5, walk 5 min, inconvenience 33% and 30 mph with HandyRides' Speed Profile on.</p>
    </section>
  );
}
