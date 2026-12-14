import { useEffect, useState } from 'react';
interface O { name: string; vehicles: Record<string, number>; fleet: number; capital: number; annual: number; cost_per_trip: number; break_even: number; served: number; avo: number }
interface R { city: string; year: number; planned: number; trips: number; options: O[]; best: string }
const STAGE: Record<string, Record<number, string>> = {
  mercer: { 2026: 'Princeton core', 2027: 'Greater Princeton', 2028: 'Route 1 corridor', 2030: 'All of Mercer' },
  montgomery: { 2026: 'Ardmore core', 2027: 'Main Line and King of Prussia', 2028: 'Main Line to Norristown', 2030: 'Southeastern Montgomery' } };
const money = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x / 1000)}k`);
/** Break-even fare of each fleet option, priced with the report's cost model. */
export default function FleetFares({ city }: { city: string }) {
  const [rows, setRows] = useState<R[]>([]);
  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/fleet_fares.json`).then(r => r.json()).then(j => setRows(j.rows)).catch(() => setRows([])); }, []);
  const rs = rows.filter(r => r.city === city); if (!rs.length) return null;
  return (
    <section>
      <h2>Fleet options and break-even fare</h2>
      <p className="lede">Every option serves at least 95% of the book, priced with the report's cost model (capital over 5 years at 8%, insurance, energy and maintenance per mile, cleaning,
        depot and telecom, remote operations, attendants in 2026, kiosks, marketing, software and overhead), with the vehicle price and per-mile costs scaled by vehicle size.
        <b> Single-size</b> fleets and the <b>right-sized mixed</b> fleet use the report engine's own plans. <b>Size-aware</b> plans re-chain the 7-seat plan's rides with fixed times,
        sending each ride to the cheapest suitable free vehicle and buying a new one only when none can; this plans the whole day at once, so it is optimistic, and its fair
        comparison is "Size-aware: all 7-seat (same chaining)". Fares here are at the 95% service level, so they are higher than the report's Table 5.2, which uses the planned fleets.</p>
      {rs.map(r => { const best = Math.min(...r.options.map(o => o.break_even));
        return <figure key={r.year} className="wide"><figcaption>{r.year}: {STAGE[city][r.year]}<span className="figsub">{r.trips.toLocaleString()} trips, planned fleet {r.planned.toLocaleString()}</span></figcaption>
          <table className="tiers"><thead><tr><th>Fleet option</th><th>Vehicles</th><th>Mix</th><th>Vehicle capital</th><th>Cost per trip</th><th>Break-even fare</th><th>AVO</th></tr></thead><tbody>
            {r.options.map(o => <tr key={o.name} className={o.break_even === best ? 'cur' : ''}><td>{o.break_even === best ? <b>{o.name}</b> : o.name}</td><td>{o.fleet.toLocaleString()}</td>
              <td>{['7', '6', '5', '2'].filter(k => o.vehicles[k]).map(k => `${o.vehicles[k].toLocaleString()}×${k}`).join(' + ')}</td><td>{money(o.capital)}</td>
              <td>${o.cost_per_trip.toFixed(2)}</td><td>{o.break_even === best ? <b>${o.break_even.toFixed(2)}</b> : `$${o.break_even.toFixed(2)}`}</td><td>{o.avo.toFixed(2)}</td></tr>)}
          </tbody></table></figure>; })}
    </section>
  );
}
