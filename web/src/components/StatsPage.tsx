import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from 'recharts';
import type { DataIndex, IndexEntry, Scenario } from '../types';
import { DAYS, SOURCE_LABEL, TIER } from '../types';
import type { RideLog } from '../App';
import Sensitivity from './Sensitivity';
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
export default function StatsPage({ sc, entry, index, log }: { sc: Scenario; entry: IndexEntry; index: DataIndex; log: RideLog[] }) {
  const s = sc.stats; const p = sc.meta.params; const fleet = sc.meta.fleet; const rep = entry.source === 'report';
  const rows = index.scenarios.filter(r => r.source === entry.source && r.city === entry.city);
  const cityName = index.cities[entry.city]?.name ?? 'Your HandyRides plan'; const hr = entry.source === 'handyrides'; const FLEETS = [...new Set(rows.map(r => r.fleet))].sort((a, b) => a - b);
  const hourly = s.hourly_requests.map((r, h) => ({ h: `${h}`, Requested: r, Served: s.hourly_served[h] }));
  const busy = s.vehicles_busy_5min.map((b, i) => ({ t: i / 12, busy: b }));
  const occ = Object.entries(s.occupancy_hours).map(([k, v]) => ({ riders: k, hours: Math.round(v) }));
  void TIER;
  const kpi: [string, string][] = [['Trips served', `${s.served.toLocaleString()} of ${s.trips.toLocaleString()} (${pct(s.served_share)})`],
    ['Trips per car', s.trips_per_vehicle.toFixed(1)], ['Riders per shared ride', s.avo.toFixed(2)], ['Average wait', `${s.avg_wait_min.toFixed(1)} min (95th percentile ${s.p95_wait_min.toFixed(1)})`],
    ['Empty driving', `${pct(s.deadhead_share)} of ${(s.vehicle_miles_occupied + s.vehicle_miles_deadhead).toLocaleString(undefined, { maximumFractionDigits: 0 })} car-miles`],
    ['Most cars busy at once', `${s.peak_vehicles_busy.toLocaleString()} of ${fleet.toLocaleString()}`]];
  if (s.report) kpi.splice(3, 0, ['AVO on all miles (PMT/VMT)', s.report.avo_all_miles.toFixed(2)]);
  if (hr) {
    const i = kpi.findIndex(k => k[0] === 'Average wait');
    kpi[i] = ['Pickup vs. requested time', `${s.avg_wait_min >= 0 ? '+' : ''}${s.avg_wait_min.toFixed(1)} min on average (negative = early, within the rider's window)`];
    kpi.splice(1, 0, ['Cars HandyRides needed', `${fleet.toLocaleString()}${s.handyrides?.planned_fleet ? ` (planned ${s.handyrides.planned_fleet.toLocaleString()})` : ''}`]);
  }
  return (
    <main className="stats">
      <h1>{cityName}: {hr ? entry.label : rep ? `${entry.year}, ${entry.stage}` : entry.day}, {fleet.toLocaleString()} cars</h1>
      <p className="eyebrow">{SOURCE_LABEL[entry.source]}{rep ? ': the highest-need Book of Business at the operator setting, as in Table S.1 of the report' : hr ? `: the smallest fleet HandyRides found to serve every ride-share group${s.handyrides?.planned_fleet ? ` (planned fleet ${s.handyrides.planned_fleet.toLocaleString()})` : ''}` : ''}</p>
      {hr ? <p className="lede">Cars carry up to {p.capacity} riders at {p.speed_mph} mph. Grouping, walk and time-window settings are those used in HandyRides; miles are 1.2 times straight-line distance, as HandyRides counts them. Waits compare each rider's pickup with the requested time in the BoB, so a negative wait is an early pickup inside the rider's window.</p> :
      <p className="lede">Cars carry up to {p.capacity} riders at {p.speed_mph} mph, wait up to {p.window_min} minutes to group riders leaving the same {p.cell_mi}-mile kiosk area, allow {Math.round(p.circuity * 100)}% extra ride distance for sharing, and spend {p.dwell_s} seconds at each stop. A group the nearest car cannot reach within {p.max_wait_min} minutes is not served.</p>}
      <dl className="kpis">{kpi.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="charts">
        <figure><figcaption>Trips requested and served by hour</figcaption>
          <ResponsiveContainer width="100%" height={240}><BarChart data={hourly}><CartesianGrid strokeDasharray="2 4" vertical={false} /><XAxis dataKey="h" /><YAxis /><Tooltip /><Legend />
            <Bar dataKey="Requested" fill="#C9D1DB" /><Bar dataKey="Served" fill="#F2B705" /></BarChart></ResponsiveContainer></figure>
        <figure><figcaption>Cars busy through the day</figcaption>
          <ResponsiveContainer width="100%" height={240}><AreaChart data={busy}><CartesianGrid strokeDasharray="2 4" vertical={false} /><XAxis dataKey="t" type="number" domain={[0, 24]} ticks={[0, 6, 12, 18, 24]} /><YAxis /><Tooltip labelFormatter={v => `${(+v).toFixed(1)} h`} />
            <Area dataKey="busy" stroke="#1C2430" fill="#F2B705" fillOpacity={0.5} /></AreaChart></ResponsiveContainer></figure>
        <figure><figcaption>Car-hours by number of riders on board</figcaption>
          <ResponsiveContainer width="100%" height={240}><BarChart data={occ}><CartesianGrid strokeDasharray="2 4" vertical={false} /><XAxis dataKey="riders" /><YAxis /><Tooltip /><Bar dataKey="hours" fill="#3D4E9A" /></BarChart></ResponsiveContainer></figure>
        <figure><figcaption>Who was served</figcaption>
          {hr ? <p className="muted">HandyRides BoBs carry no rider characteristics, so there are no rider groups.</p> : rep ? <p className="muted">Riders were chosen by their MOVES probability of taking an AV, the report's highest-need book; the 2020 data has no ages, so there are no rider groups.</p> : <table className="tiers"><thead><tr><th>Group</th><th>Trips</th><th>Served</th></tr></thead><tbody>
            {Object.entries(s.by_tier).filter(([, v]) => v.trips).map(([k, v]) => <tr key={k}><td>{TIER[+k]}</td><td>{v.trips.toLocaleString()}</td><td>{pct(v.served / v.trips)}</td></tr>)}
          </tbody></table>}</figure>
      </div>
      {!rep && entry.city === 'montgomery' && <Sensitivity fleet={fleet} />}
      {rows.length > 0 && <>
        <h2>{hr ? 'All HandyRides plans for this area' : rep ? 'All four stages' : 'All days and fleet sizes'}</h2>
        {!rep && !hr && <figure className="wide"><figcaption>Share of the Book of Business served</figcaption>
          <ResponsiveContainer width="100%" height={260}><LineChart data={DAYS.map(d => ({ d, ...Object.fromEntries(FLEETS.map(f => [`${f} cars`, (rows.find(r => r.day === d && r.fleet === f)?.served_share ?? 0) * 100])) }))}>
            <CartesianGrid strokeDasharray="2 4" vertical={false} /><XAxis dataKey="d" /><YAxis unit="%" domain={[0, 100]} /><Tooltip formatter={(v: number) => `${v.toFixed(1)}%`} /><Legend />
            {FLEETS.map((f, i) => <Line key={f} dataKey={`${f} cars`} stroke={['#F2B705', '#1F8A8A', '#3D4E9A', '#1C2430'][i]} strokeWidth={2} />)}</LineChart></ResponsiveContainer></figure>}
        <table className="grid"><thead><tr><th>{hr ? 'Plan' : rep ? 'Stage' : 'Day'}</th><th>Cars</th><th>Trips</th><th>Served</th><th>Trips per car</th><th>Riders per ride</th><th>Avg wait (min)</th><th>Empty driving</th>{rep && <th>AVO, all miles</th>}</tr></thead><tbody>
          {rows.map(r => <tr key={r.id} className={r.id === entry.id ? 'cur' : ''}><td>{hr ? r.label : rep ? `${r.year}: ${r.stage}` : r.day}</td><td>{r.fleet.toLocaleString()}</td><td>{r.trips.toLocaleString()}</td><td>{pct(r.served_share)}</td>
            <td>{r.trips_per_vehicle}</td><td>{r.avo}</td><td>{r.avg_wait_min}</td><td>{pct(r.deadhead_share)}</td>{rep && <td>{r.avo_all_miles}</td>}</tr>)}</tbody></table></>}
      {log.length > 0 && <><h2>Rides you called this session</h2><ul className="log">{log.map((l, i) => <li key={i} className={l.ok ? 'ok' : 'no'}>{l.text}</li>)}</ul></>}
    </main>
  );
}
