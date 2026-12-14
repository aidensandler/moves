/** Vehicle plans as stop sequences, and insertion of a new ride into a vehicle's remaining day.
 *  A stop picks up and/or drops off riders. A pickup is never served before the rider is ready
 *  (the time already promised, or the requested time for a new rider). Travel is 1.2 x straight-line
 *  miles at the scenario's speed, plus a dwell at every stop. */
import type { Leg, Scenario } from './types';
import { Fleet, miles } from './fleet';
import { isSchoolRider } from './school';

export interface Stop { lat: number; lon: number; t: number; pick: number[]; drop: number[]; floor?: number }  // floor: never served before its original time
export interface Plan { v: number; t0: number; lat: number; lon: number; onboard: number[]; stops: Stop[] }
export interface Timed { stops: Stop[]; legs: Leg[]; pick: Map<number, number>; drop: Map<number, number>; end: number }

const near = (a: Stop, lat: number, lon: number, t: number) => Math.abs(a.lat - lat) < 1e-4 && Math.abs(a.lon - lon) < 1e-4 && Math.abs(a.t - t) < 180;

/** The vehicle's remaining plan from time t: where it is, who is on board and the stops still to make. */
export function currentPlan(fleet: Fleet, v: number, t: number): Plan {
  const s = fleet.at(t)[v]; const info = fleet.riderInfo(v); const onboard: number[] = []; const ev: { lat: number; lon: number; t: number; r: number; kind: 'p' | 'd' }[] = [];
  for (const [r, x] of info) {
    if (x.pickT <= t && x.dropT > t) onboard.push(r);
    if (x.pickT > t) ev.push({ lat: x.pLat, lon: x.pLon, t: x.pickT, r, kind: 'p' });
    if (x.dropT > t) ev.push({ lat: x.dLat, lon: x.dLon, t: x.dropT, r, kind: 'd' });
  }
  ev.sort((a, b) => a.t - b.t || (a.kind === 'd' ? -1 : 1));
  const stops: Stop[] = [];
  for (const e of ev) {
    let st = stops[stops.length - 1];
    if (!st || !near(st, e.lat, e.lon, e.t)) { st = { lat: e.lat, lon: e.lon, t: e.t, pick: [], drop: [], floor: e.t }; stops.push(st); }
    (e.kind === 'p' ? st.pick : st.drop).push(e.r); st.floor = Math.max(st.floor ?? -Infinity, e.t);
  }
  const lat = isNaN(s.lat) ? (stops[0]?.lat ?? NaN) : s.lat, lon = isNaN(s.lon) ? (stops[0]?.lon ?? NaN) : s.lon;
  return { v, t0: t, lat, lon, onboard, stops };
}

/** Time a stop sequence: drive between stops, wait at a pickup until its riders are ready, dwell at each stop. */
export function timePlan(p: Plan, sc: Scenario, ready: (r: number) => number): Timed {
  const vel = sc.meta.params.speed_mph / 3600, dwell = sc.meta.params.dwell_s ?? 30;
  let t = p.t0, lat = p.lat, lon = p.lon; let on = [...p.onboard]; const legs: Leg[] = []; const pick = new Map<number, number>(); const drop = new Map<number, number>(); const out: Stop[] = [];
  for (const st of p.stops) {
    const travel = miles(lat, lon, st.lat, st.lon) / vel;
    let depart = t, arrive = t + travel;
    const rd = Math.max(st.floor ?? -Infinity, ...(st.pick.length ? st.pick.map(ready) : [-Infinity]));
    if (arrive < rd) { depart = Math.max(t, rd - travel); arrive = depart + travel; }
    if (travel > 0.5) legs.push([p.v, Math.round(depart), Math.round(arrive), lat, lon, st.lat, st.lon, on.length ? 1 : 0, [...on]]);
    for (const r of st.drop) { drop.set(r, arrive); on = on.filter(x => x !== r); }
    for (const r of st.pick) { pick.set(r, arrive); on.push(r); }
    out.push({ ...st, t: arrive }); t = arrive + dwell; lat = st.lat; lon = st.lon;
  }
  return { stops: out, legs, pick, drop, end: t };
}

export interface RideRequest { olat: number; olon: number; dlat: number; dlon: number; party: number; age: number; female: boolean; t: number; maxDetour: number }
export interface Offer {
  v: number; riders: number[]; plan: Timed; before: Timed; now: number; pickT: number; dropT: number; wait: number; detour: number;
  delayed: { r: number; mins: number }[]; shared: number; reason?: string
}

/** Best feasible insertion of a ride (pickup then drop-off) into any vehicle's remaining stops. */
export function findOffer(fleet: Fleet, sc: Scenario, req: RideRequest, now: number): Offer | { reason: string } {
  const cap = sc.meta.params.capacity, vel = sc.meta.params.speed_mph / 3600, maxWait = (sc.meta.params.max_wait_min || 15) * 60;
  const directT = miles(req.olat, req.olon, req.dlat, req.dlon) / vel;
  if (req.party > cap) return { reason: `A party of ${req.party} is more than the ${cap} seats in each car.` };
  const T = sc.trips; const isKid = (r: number) => (T.age[r] >= 0 && T.age[r] < 18) || T.tier[r] === 1;
  const demographics = sc.meta.source === 'synthetic' || !sc.meta.source;
  const newKid = demographics && req.age >= 0 && req.age < 18;
  const at = fleet.at(now); const cands = at.map(s => ({ v: s.v, d: isNaN(s.lat) ? 1e9 : miles(s.lat, s.lon, req.olat, req.olon) })).sort((a, b) => a.d - b.d).slice(0, 40);
  const fake = Array.from({ length: req.party }, (_, k) => -1 - k);   // placeholders for the new riders
  let best: Offer | null = null; let bestCost = Infinity; const why = { reach: 0, wait: 0, detour: 0, seats: 0, kids: 0, late: 0 };
  const dwellS = sc.meta.params.dwell_s ?? 30;
  for (const { v, d } of cands) {
    if (d / vel > maxWait + Math.max(0, req.t - now)) { why.reach++; continue; }
    const base = currentPlan(fleet, v, now);
    const promised = new Map<number, number>(); const ride0 = new Map<number, number>(); const info = fleet.riderInfo(v);
    for (const [r, x] of info) { promised.set(r, x.pickT); ride0.set(r, x.dropT - x.pickT); }
    const ready = (r: number) => (r < 0 ? req.t : promised.get(r) ?? now);
    const before = timePlan(base, sc, ready);
    const n = base.stops.length;
    // try pickup slot i and drop-off slot j (j >= i) among the stops in the next 90 minutes
    const lim = base.stops.findIndex(s => s.t > req.t + 5400); const top = lim < 0 ? n : Math.min(n, lim + 1);
    for (let i = 0; i <= top; i++) for (let j = i; j <= Math.min(top, i + 6); j++) {
      const stops = base.stops.map(s => ({ ...s, pick: [...s.pick], drop: [...s.drop] }));
      stops.splice(j, 0, { lat: req.dlat, lon: req.dlon, t: 0, pick: [], drop: [...fake] });
      stops.splice(i, 0, { lat: req.olat, lon: req.olon, t: 0, pick: [...fake], drop: [] });
      const tp = timePlan({ ...base, stops }, sc, ready);
      const pk = tp.pick.get(fake[0])!, dr = tp.drop.get(fake[0])!; const wait = pk - req.t, ride = dr - pk;
      if (wait > maxWait) { why.wait++; continue; }
      if (ride - dwellS > (1 + req.maxDetour) * directT + 60) { why.detour++; continue; }
      // capacity and the children-only rule along the new route
      let on = [...base.onboard]; let ok = on.length + 0 <= cap;
      for (const st of tp.stops) {
        on = on.filter(r => !st.drop.includes(r)); on.push(...st.pick);
        if (on.length > cap) { ok = false; why.seats++; break; }
        if (demographics && on.some(r => r >= 0) && on.some(r => r < 0) && on.filter(r => r >= 0).some(r => isKid(r) !== newKid)) { ok = false; why.kids++; break; }
        // school runs carry school children only, whatever the data source
        if (!newKid && on.some(r => r < 0) && on.some(r => r >= 0 && isSchoolRider(sc, r))) { ok = false; why.kids++; break; }
      }
      if (!ok) continue;
      // riders already in the plan: pickups at most 5 minutes later than promised, rides within their detour allowance
      const delayed: { r: number; mins: number }[] = []; let bad = false;
      for (const [r, x] of tp.pick) if (r >= 0) {
        const dl = x - (promised.get(r) ?? x); if (dl > 300) { bad = true; why.late++; break; }
        const d0 = x - (before.pick.get(r) ?? x); if (d0 > 30) delayed.push({ r, mins: d0 / 60 });
      }
      if (bad) continue;
      for (const [r, x] of tp.drop) if (r >= 0) {
        const x0 = info.get(r); const pk0 = tp.pick.get(r) ?? x0?.pickT ?? now;
        const dT = x0 ? miles(x0.pLat, x0.pLon, x0.dLat, x0.dLon) / vel : 0;
        const allow = Math.max(ride0.get(r) ?? 0, (1 + Math.max(sc.meta.params.circuity, 0.2) + 0.1) * dT) + 120;   // their own detour allowance
        if (x - pk0 > allow) { bad = true; why.late++; break; }
        const dl = x - (before.drop.get(r) ?? x); if (dl > 30 && !delayed.some(d => d.r === r)) delayed.push({ r, mins: dl / 60 });
      }
      if (bad) continue;
      const extra = tp.end - before.end; const cost = wait + ride + 0.5 * Math.max(0, extra) + 0.25 * delayed.reduce((a, b) => a + b.mins * 60, 0);
      if (cost < bestCost) {
        bestCost = cost;
        const sharedRiders = new Set<number>(); let o = [...base.onboard];
        for (const st of tp.stops) { o = o.filter(r => !st.drop.includes(r)); o.push(...st.pick); if (o.some(r => r < 0)) o.filter(r => r >= 0).forEach(r => sharedRiders.add(r)); }
        best = { v, riders: fake, plan: tp, before, now, pickT: pk, dropT: dr, wait: wait / 60, detour: Math.max(0, (ride - dwellS) / Math.max(directT, 1) - 1), delayed, shared: sharedRiders.size };
      }
    }
  }
  if (best) return best;
  const top = Object.entries(why).sort((a, b) => b[1] - a[1])[0];
  const msg: Record<string, string> = {
    reach: `No car is close enough to reach you within ${Math.round(maxWait / 60)} minutes.`,
    kids: newKid ? 'Every nearby car is carrying adults, and children ride only with children.' : 'Every nearby car is on a school run, and school runs carry only school children.',
    wait: `No car can reach you within ${Math.round(maxWait / 60)} minutes.`, detour: 'Every car that could reach you would take you too far out of your way. Try a larger detour allowance.',
    seats: 'Every nearby car is full at that time.', late: 'Fitting you in would make riders already booked late.' };
  return { reason: (top && top[1] ? msg[top[0]] : 'No car is free to take this ride at that time.') + ' Try a later time, a larger detour allowance or a larger fleet.' };
}

/** Commit an offer: add the new riders to the trip table and replace the vehicle's remaining legs. */
export function acceptOffer(fleet: Fleet, sc: Scenario, o: Offer, req: RideRequest): number[] {
  const T = sc.trips; const ids: number[] = [];
  for (let k = 0; k < o.riders.length; k++) {
    const id = T.name.length; ids.push(id);
    T.name.push(k === 0 ? 'You' : `Your guest ${k}`); T.age.push(req.age); T.female.push(req.female ? 1 : 0); T.tier.push(9); T.o.push('O'); T.d.push('O'); T.school.push('');
    T.pav?.push(-1); T.req.push(Math.round(req.t)); T.pick.push(Math.round(o.pickT)); T.drop.push(Math.round(o.dropT)); T.veh.push(o.v);
    T.olat.push(req.olat); T.olon.push(req.olon); T.dlat.push(req.dlat); T.dlon.push(req.dlon);
  }
  const map = (r: number) => (r < 0 ? ids[-1 - r] : r);
  const legs = o.plan.legs.map(l => [l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8].map(map)] as Leg);
  fleet.replaceFuture(o.v, o.now, legs);
  for (const [r, x] of o.plan.pick) if (r >= 0) T.pick[r] = Math.round(x);
  for (const [r, x] of o.plan.drop) if (r >= 0) T.drop[r] = Math.round(x);
  return ids;
}

/** Inconvenience: time on board compared with a direct trip at the same speed (0% = direct). */
export function inconvenience(sc: Scenario, fleet: Fleet, v: number, r: number): { ride: number; direct: number; score: number } | null {
  const x = fleet.riderInfo(v).get(r); if (!x) return null;
  const vel = sc.meta.params.speed_mph / 3600; const direct = miles(x.pLat, x.pLon, x.dLat, x.dLon) / vel;
  const ride = x.dropT - x.pickT - (sc.meta.params.dwell_s ?? 0);   // time moving with the rider aboard (boarding stop excluded, as in the offer)
  return { ride, direct, score: direct > 30 ? Math.max(0, ride / direct - 1) : 0 };
}

/** Service area: convex hull of every trip origin and destination in the scenario (lon, lat ring). */
export function serviceArea(sc: Scenario): [number, number][] {
  const T = sc.trips; const p: [number, number][] = [];
  for (let r = 0; r < T.olat.length; r++) { if (!isNaN(T.olat[r])) p.push([T.olon[r], T.olat[r]]); if (!isNaN(T.dlat[r])) p.push([T.dlon[r], T.dlat[r]]); }
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], hi: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  const ring = [...lo.slice(0, -1), ...hi.slice(0, -1)]; return [...ring, ring[0]];
}
/** Inside the service area, or within a quarter mile of its edge. */
export function inArea(ring: [number, number][], lat: number, lon: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return true;
  for (let i = 1; i < ring.length; i++) {   // distance to each edge, in miles
    const [x1, y1] = ring[i - 1], [x2, y2] = ring[i]; const kx = 53, ky = 69;
    const dx = (x2 - x1) * kx, dy = (y2 - y1) * ky, px = (lon - x1) * kx, py = (lat - y1) * ky; const L = dx * dx + dy * dy;
    const f = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0; if (Math.hypot(px - f * dx, py - f * dy) < 0.25) return true;
  }
  return false;
}
