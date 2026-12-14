import type { Scenario } from '../types';
import type { FleetPlan } from '../optimize';
/** Fewest cars at full satisfaction, next to the planned fleet. */
export default function FleetSize({ sc, plans }: { sc: Scenario; plans: { all: FleetPlan; same: FleetPlan } | null }) {
  if (!plans) return null;
  const s = sc.stats; const n = (x: number) => x.toLocaleString();
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const kpi: [string, string, string][] = [
    ['Every rider served on time', `about ${n(plans.all.used)} cars`, `${pct(plans.all.servedAll)} of riders, each at the promised or requested time`],
    ['Same riders as the plan', `${n(plans.same.used)} cars`, plans.same.keptSimulated ? `${pct(s.served_share)} of riders; the simulated plan is already this lean (the quick re-plan found no saving)` : `${pct(s.served_share)} of riders, same pickup and drop-off times`],
    ['Planned fleet', `${n(sc.meta.fleet)} cars`, sc.meta.source === 'handyrides' ? 'the fleet HandyRides found' : 'as simulated'],
    ['Riders added', n(plans.all.added), 'unserved in the plan; each gets a direct ride at the requested time'],
    ['Most cars out at once', n(plans.all.peak), `every rider (${n(plans.same.peak)} for the same riders)`],
    ['Waits at the depot', n(plans.all.depotReturns), 'trips back to the depot between rides instead of waiting on the street'],
  ];
  return (
    <section>
      <h2>Fleet size: fewest cars at full satisfaction</h2>
      <p className="lede">Rides keep their promised pickup and drop-off times, so no rider waits longer than in the plan. Each ride goes to the nearest car that is
        already free and can reach the pickup in time; a new car leaves the depot only when none can. Cars that are not needed stay parked, and cars with a
        long gap between rides return to the depot. "Every rider" also serves the riders the plan left unserved, which is the most satisfying result and needs
        the most cars. This chaining is a fast heuristic, so the counts are upper bounds: a full optimization could need somewhat fewer cars.</p>
      <dl className="kpis">{kpi.map(([k, v, note]) => <div key={k}><dt>{k}</dt><dd>{v}<small>{note}</small></dd></div>)}</dl>
    </section>
  );
}
