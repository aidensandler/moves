import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Scenario } from '../types';
import { schoolSavings } from '../school';
const AX = { fill: '#16181B', fontSize: 12, fontWeight: 600 }; const TT = { background: '#FFFFFF', border: '2px solid #000', borderRadius: 4, color: '#16181B' };
/** School children's morning trips: this service compared with a conventional school bus and with a parent driving. */
export default function SchoolSavings({ sc }: { sc: Scenario }) {
  const s = useMemo(() => schoolSavings(sc), [sc]);
  if (!s) return null;
  const m = (x: number) => `${x.toFixed(1)} min`;
  const kpi: [string, string][] = [
    ['Children riding to school (6:00 to 9:30 a.m.)', `${s.n.toLocaleString()} at ${s.schools.toLocaleString()} schools`],
    ['This service, door to door', `${m(s.moves)} (${m(s.movesWait)} wait + ${m(s.movesRide)} ride)`],
    ['Conventional school bus, on board', `${m(s.bus)} (${s.buses.toLocaleString()} modeled routes)`],
    ['Parent driving straight there', m(s.car)],
    ['Time saved vs. the school bus', `${m(s.saved)} per child, ${Math.round(s.savedHours).toLocaleString()} child-hours each morning`],
    ['Children who get there faster', `${Math.round(s.shareFaster * 100)}%`],
  ];
  return (
    <section>
      <h2>School children: time saved</h2>
      <p className="lede">Morning trips to school. The conventional bus is modeled for each school: children are grouped by direction into buses of 48 seats,
        and each bus collects its stops from the farthest child inward, with 30 seconds per stop at the same speed as this fleet. Its time counts only the ride,
        not waiting at the bus stop, so the comparison favours the school bus. This service's time includes each child's wait for a car.</p>
      <dl className="kpis">{kpi.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <figure className="wide"><figcaption>Minutes from start of trip to school</figcaption>
        <ResponsiveContainer width="100%" height={260}><BarChart data={s.hist}><CartesianGrid stroke="#D9DCDF" strokeDasharray="2 4" vertical={false} />
          <XAxis tick={AX} stroke="#000" dataKey="bin" /><YAxis tick={AX} stroke="#000" /><Tooltip contentStyle={TT} labelStyle={{ color: '#16181B', fontWeight: 700 }} />
          <Legend wrapperStyle={{ color: '#16181B', fontWeight: 600 }} />
          <Bar dataKey="moves" name="This service (wait + ride)" fill="#E77500" stroke="#000" strokeWidth={1} />
          <Bar dataKey="bus" name="Conventional school bus (ride only)" fill="#FFC20E" stroke="#000" strokeWidth={1} /></BarChart></ResponsiveContainer></figure>
    </section>
  );
}
