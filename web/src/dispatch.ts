import type { Leg, Scenario } from './types';
import { Fleet, miles } from './fleet';

export interface RideRequest { olat: number; olon: number; dlat: number; dlon: number; party: number; riderAge: number; female: boolean; t: number }
export interface RideResult { ok: boolean; vehicle?: number; pickup?: number; dropoff?: number; reason?: string; riderIdx?: number[] }

/** Give the request to the free car that can reach the pickup first.
 *  A car is free if it has no passengers now and its ride fits before its next scheduled leg. */
export function dispatchRide(fleet: Fleet, sc: Scenario, r: RideRequest): RideResult {
  const p = sc.meta.params, vel = p.speed_mph / 3600, cap = p.capacity;
  if (r.party > cap) return { ok: false, reason: `Party of ${r.party} is larger than the car capacity of ${cap}.` };
  const now = fleet.at(r.t); const trip = miles(r.olat, r.olon, r.dlat, r.dlon);
  let best: { v: number; pick: number; drop: number; dh: number } | null = null; let nextFree = Infinity;
  for (const s of now) {
    if (s.riders.length || isNaN(s.lat)) continue;
    const dh = miles(s.lat, s.lon, r.olat, r.olon);
    const pick = r.t + dh / vel, drop = pick + p.dwell_s + trip / vel;
    const nxt = fleet.byVeh[s.v].find(l => l[1] >= r.t);
    const nextStart = nxt ? nxt[1] : Infinity;
    // returning to the next scheduled pickup must also fit
    const back = nxt ? miles(r.dlat, r.dlon, nxt[3], nxt[4]) / vel : 0;
    if (drop + p.dwell_s + back > nextStart) { nextFree = Math.min(nextFree, (fleet.byVeh[s.v].filter(l => l[1] >= r.t).pop()?.[2] ?? Infinity)); continue; }
    if (!best || pick < best.pick) best = { v: s.v, pick, drop, dh };
  }
  if (!best) return { ok: false, reason: 'Every car is carrying riders or committed to an upcoming pickup. Try a later time or a larger fleet.' };
  if (best.pick - r.t > p.max_wait_min * 60) return { ok: false, reason: `The nearest free car is ${Math.round((best.pick - r.t) / 60)} minutes away, beyond the ${p.max_wait_min}-minute limit.` };
  const T = sc.trips; const idx: number[] = [];
  for (let k = 0; k < r.party; k++) {
    idx.push(T.name.length);
    T.name.push(k === 0 ? 'You' : `Your guest ${k}`); T.age.push(r.riderAge); T.female.push(r.female ? 1 : 0); T.tier.push(9);
    T.o.push('O'); T.d.push('O'); T.school.push(''); T.req.push(Math.round(r.t)); T.pick.push(Math.round(best.pick)); T.drop.push(Math.round(best.drop));
    T.veh.push(best.v); T.pav?.push(-1); T.olat.push(r.olat); T.olon.push(r.olon); T.dlat.push(r.dlat); T.dlon.push(r.dlon);
  }
  const s = now[best.v];
  const dead: Leg = [best.v, Math.round(r.t), Math.round(best.pick), s.lat, s.lon, r.olat, r.olon, 0, []];
  const ride: Leg = [best.v, Math.round(best.pick + p.dwell_s), Math.round(best.drop), r.olat, r.olon, r.dlat, r.dlon, 1, idx];
  if (best.dh > 0.01) fleet.add(dead); fleet.add(ride);
  return { ok: true, vehicle: best.v, pickup: best.pick, dropoff: best.drop, riderIdx: idx };
}
