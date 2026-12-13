import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Scenario } from '../types';
import { tripTypeBins } from '../tripTypes';
const AX = { fill: '#16181B', fontSize: 12, fontWeight: 600 }; const TT = { background: '#FFFFFF', border: '2px solid #000', borderRadius: 4, color: '#16181B' };
const label = (i: number) => { const m = i * 5, h = Math.floor(m / 60) % 24; return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
/** Daily trip origins by 5-minute block, stacked by trip type (like the MOVES "Daily personTrips in ODD by 5 Minute Block" chart). */
export default function TripTypeChart({ sc, version }: { sc: Scenario; version?: number }) {
  const tb = useMemo(() => tripTypeBins(sc), [sc, version]);
  const data = useMemo(() => tb.bins.map((b, i) => ({ t: label(i), ...Object.fromEntries(tb.labels.map((l, k) => [l, b[k]])) })), [tb]);
  const total = tb.bins.reduce((a, b) => a + b.reduce((x, y) => x + y, 0), 0);
  return (
    <figure className="wide">
      <figcaption>Daily trips by 5-minute block<span className="figsub">{total.toLocaleString()} trips in the Book of Business, by requested start time</span></figcaption>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data} barCategoryGap={0} margin={{ top: 6, right: 8, bottom: 30, left: 0 }}>
          <CartesianGrid stroke="#D9DCDF" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="t" tick={{ ...AX, fontSize: 11 }} stroke="#000" interval={11} angle={-40} textAnchor="end" height={50} />
          <YAxis tick={AX} stroke="#000" label={{ value: 'Trip origins', angle: -90, position: 'insideLeft', fill: '#16181B', fontSize: 12, fontWeight: 700 }} />
          <Tooltip contentStyle={TT} labelStyle={{ color: '#16181B', fontWeight: 700 }} />
          <Legend verticalAlign="top" align="right" wrapperStyle={{ color: '#16181B', fontWeight: 600, paddingBottom: 6 }} />
          {tb.labels.map((l, k) => <Bar key={l} dataKey={l} stackId="a" fill={tb.colors[k]} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
