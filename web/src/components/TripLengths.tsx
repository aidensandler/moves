import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
interface TL { city: string; year: number; trips: number; mean: number; median: number; p90: number; under2: number; bins: string[]; share: number[] }
const AX = { fill: '#16181B', fontSize: 11, fontWeight: 600 }; const TT = { background: '#FFFFFF', border: '2px solid #000', borderRadius: 4, color: '#16181B' };
const COL: Record<number, string> = { 2026: '#FFC20E', 2027: '#E77500', 2028: '#2F7BF5', 2030: '#16181B' };
const NAME: Record<string, string> = { mercer: 'Mercer', montgomery: 'Montgomery' };
/** Trip length (straight-line GCDistance) in each team Book of Business, both counties. */
export default function TripLengths() {
  const [d, setD] = useState<TL[]>([]);
  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/trip_lengths.json`).then(r => r.json()).then(setD).catch(() => setD([])); }, []);
  if (!d.length) return null;
  return (
    <section>
      <h2>Trip length distribution</h2>
      <p className="lede">Share of each Book of Business by straight-line trip length (GCDistance, miles). Trips start at 0.5 mi, the TAM's lower limit.</p>
      <div className="charts">
        {['mercer', 'montgomery'].map(c => { const rs = d.filter(r => r.city === c);
          const data = rs[0].bins.map((b, i) => ({ b, ...Object.fromEntries(rs.map(r => [String(r.year), +(r.share[i] * 100).toFixed(1)])) }));
          return <figure key={c}><figcaption>{NAME[c]}</figcaption>
            <ResponsiveContainer width="100%" height={260}><BarChart data={data}><CartesianGrid stroke="#D9DCDF" strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="b" tick={AX} stroke="#000" interval={0} angle={-30} textAnchor="end" height={44} /><YAxis tick={AX} stroke="#000" unit="%" />
              <Tooltip contentStyle={TT} formatter={(v: number) => `${v}%`} labelFormatter={l => `${l} mi`} /><Legend wrapperStyle={{ fontWeight: 600 }} />
              {rs.map(r => <Bar key={r.year} dataKey={String(r.year)} name={`${r.year}`} fill={COL[r.year]} stroke="#000" strokeWidth={0.6} />)}</BarChart></ResponsiveContainer>
            <table className="tiers"><thead><tr><th>Book</th><th>Trips</th><th>Mean mi</th><th>Median</th><th>90th pct.</th><th>Under 2 mi</th></tr></thead><tbody>
              {rs.map(r => <tr key={r.year}><td>{r.year}</td><td>{r.trips.toLocaleString()}</td><td>{r.mean.toFixed(2)}</td><td>{r.median.toFixed(2)}</td><td>{r.p90.toFixed(2)}</td><td>{Math.round(r.under2 * 100)}%</td></tr>)}</tbody></table>
          </figure>; })}
      </div>
    </section>
  );
}
