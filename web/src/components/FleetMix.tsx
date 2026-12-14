import { useEffect, useState } from 'react';
interface M { fleet: number; served: number; avo: number; avo_loaded: number; riders_per_ride: number; rideshare: number; wait: number; price?: number; cost: number; mix?: Record<string, number> }
interface Row { city: string; year: number; planned: number; trips: number; models: Record<string, M>; mixed: M & { mix: Record<string, number> } }
interface FM { target: number; price7: Record<string, number>; ratio: Record<string, number>; rows: Row[] }
const STAGE: Record<string, Record<number, string>> = {
  mercer: { 2026: 'Princeton core', 2027: 'Greater Princeton', 2028: 'Route 1 corridor', 2030: 'All of Mercer' },
  montgomery: { 2026: 'Ardmore core', 2027: 'Main Line and King of Prussia', 2028: 'Main Line to Norristown', 2030: 'Southeastern Montgomery' } };
const money = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x / 1000)}k`);
/** Fleet by vehicle size: vehicles needed, start-up cost, ride sharing and occupancy for 7-, 6-, 5- and 2-seat models and a mixed fleet. */
export default function FleetMix({ city }: { city: string }) {
  const [d, setD] = useState<FM | null>(null);
  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/fleet_mix.json`).then(r => r.json()).then(setD).catch(() => setD(null)); }, []);
  if (!d) return null; const rows = d.rows.filter(r => r.city === city); if (!rows.length) return null;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <section>
      <h2>Fleet by vehicle size</h2>
      <p className="lede">For each Book of Business and vehicle model, the report's engine at the operator setting (with that many seats) finds the smallest fleet that serves
        at least {Math.round(d.target * 100)}% of trips. The mixed fleet keeps the 7-seat plan but gives each vehicle the smallest model that fits the largest group it carries,
        so service is the same with cheaper vehicles. Start-up cost is vehicles times price; 7-seat prices follow the report's cost model
        ({Object.entries(d.price7).map(([y, p]) => `${y} ${money(p)}`).join(', ')}), and the other models are priced at {Object.entries(d.ratio).filter(([k]) => k !== '7').map(([k, r]) => `${Math.round(r * 100)}% (${k} seats)`).join(', ')} of a 7-seat vehicle (assumptions).
        Ride share is the share of riders who travel with at least one other rider; AVO is passenger miles per vehicle mile, empty miles included.</p>
      {rows.map(r => (
        <figure key={r.year} className="wide"><figcaption>{r.year}: {STAGE[city][r.year]}<span className="figsub">{r.trips.toLocaleString()} trips, planned fleet {r.planned.toLocaleString()}</span></figcaption>
          <table className="tiers"><thead><tr><th>Model</th><th>Vehicles</th><th>Start-up cost</th><th>Riders sharing a ride</th><th>AVO</th><th>Riders per ride</th><th>Served</th><th>Avg wait</th></tr></thead><tbody>
            {(['7', '6', '5', '2'] as const).map(k => { const m = r.models[k]; return <tr key={k}><td>{k}-seat{k === '2' ? ' (robotaxi)' : ''}</td><td>{m.fleet.toLocaleString()}</td><td>{money(m.cost)}</td>
              <td>{pct(m.rideshare)}</td><td>{m.avo.toFixed(2)}</td><td>{m.riders_per_ride.toFixed(2)}</td><td>{pct(m.served)}</td><td>{m.wait.toFixed(1)} min</td></tr>; })}
            <tr className="cur"><td><b>Mixed</b>: {(['7', '6', '5', '2'] as const).filter(k => r.mixed.mix[k]).map(k => `${r.mixed.mix[k].toLocaleString()}×${k}`).join(' + ')}</td><td>{r.mixed.fleet.toLocaleString()}</td><td><b>{money(r.mixed.cost)}</b></td>
              <td>{pct(r.mixed.rideshare)}</td><td>{r.mixed.avo.toFixed(2)}</td><td>{r.mixed.riders_per_ride.toFixed(2)}</td><td>{pct(r.mixed.served)}</td><td>{r.mixed.wait.toFixed(1)} min</td></tr>
          </tbody></table></figure>))}
    </section>
  );
}
