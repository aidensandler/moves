const AX = { fill: '#16181B', fontSize: 12, fontWeight: 600 }; const TT = { background: '#FFFFFF', border: '2px solid #000', borderRadius: 4, color: '#16181B' };
import { useEffect, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
interface Row { fleet: number; day: string; parameter: string; value: number; served_share: number; trips_per_vehicle: number; avo: number; avg_wait_min: number; p95_wait_min: number; deadhead_share: number }
const PARAMS: Record<string, { label: string; fmt: (v: number) => string }> = {
  cell: { label: 'Walk to the pickup point', fmt: v => `${Math.round(v / 0.05)} min` },
  cap: { label: 'Seats per car', fmt: v => `${v}` },
  circ: { label: 'Extra ride distance allowed for sharing', fmt: v => `${Math.round(v * 100)}%` },
  speed: { label: 'Car speed', fmt: v => `${v} mph` },
  dwell: { label: 'Time at each stop', fmt: v => `${v} s` },
  window: { label: 'Time a car waits to group riders', fmt: v => `${v} min` },
};
const METRICS: Record<string, { label: string; scale: (v: number) => number; unit: string }> = {
  served_share: { label: 'Trips served', scale: v => v * 100, unit: '%' }, trips_per_vehicle: { label: 'Trips per car', scale: v => v, unit: '' },
  avo: { label: 'Riders per shared ride', scale: v => v, unit: '' }, avg_wait_min: { label: 'Average wait', scale: v => v, unit: ' min' },
  deadhead_share: { label: 'Empty driving', scale: v => v * 100, unit: '%' },
};
const COLORS: Record<string, string> = { Mon: '#E89F00', Wed: '#00B39A', Fri: '#2F7BF5', Sat: '#E2231A' };
export default function Sensitivity({ fleet }: { fleet: number }) {
  const [rows, setRows] = useState<Row[]>([]); const [param, setParam] = useState('speed'); const [metric, setMetric] = useState('served_share');
  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/sweep.json`).then(r => r.json()).then(setRows).catch(() => setRows([])); }, []);
  const sub = rows.filter(r => r.fleet === fleet && r.parameter === param); const days = [...new Set(sub.map(r => r.day))];
  const vals = [...new Set(sub.map(r => r.value))].sort((a, b) => a - b); const m = METRICS[metric];
  const data = vals.map(v => ({ x: PARAMS[param].fmt(v), ...Object.fromEntries(days.map(d => [d, m.scale(sub.find(r => r.day === d && r.value === v)?.[metric as keyof Row] as number ?? 0)])) }));
  if (!rows.length) return null;
  return (
    <section>
      <h2>How the operating settings change results</h2>
      <p className="lede">Each line is a different Book of Business for {fleet.toLocaleString()} cars. Every other setting stays at its default: 5-minute walk, 4 seats, 20% extra distance, 18 mph, 60-second stops and a 5-minute grouping wait.</p>
      <div className="scenario sens-controls">
        <label>Setting <select value={param} onChange={e => setParam(e.target.value)}>{Object.entries(PARAMS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></label>
        <label>Result <select value={metric} onChange={e => setMetric(e.target.value)}>{Object.entries(METRICS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></label>
      </div>
      <figure className="wide"><figcaption>{m.label} by {PARAMS[param].label.toLowerCase()}</figcaption>
        <ResponsiveContainer width="100%" height={280}><LineChart data={data}><CartesianGrid stroke="#D9DCDF" strokeDasharray="2 4" vertical={false} /><XAxis tick={AX} stroke="#000" dataKey="x" /><YAxis tick={AX} stroke="#000" unit={m.unit} />
          <Tooltip contentStyle={TT} labelStyle={{ color: '#16181B', fontWeight: 700 }} formatter={(v: number) => `${v.toFixed(2)}${m.unit}`} /><Legend wrapperStyle={{ color: '#16181B', fontWeight: 600 }} />
          {days.map(d => <Line key={d} dataKey={d} name={`${d} BoB`} stroke={COLORS[d] ?? '#1C2430'} strokeWidth={2} dot />)}</LineChart></ResponsiveContainer></figure>
    </section>
  );
}
