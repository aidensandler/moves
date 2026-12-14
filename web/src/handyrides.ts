/** Read Kornhauser's HandyRides exports into an app Scenario.
 *  VOP_LONG.csv: one row per point of each vehicle's day (veh, seq, Lat, Lng, Time [min], Occ, Type, Group, Seg, Riders, ...).
 *  Consecutive rows of the same moving segment (Type service or empty, same Group and Seg) form one leg.
 *  Riders are 1-based row numbers in the BoB CSV, so an optional BoB adds each rider's requested time and trip ends.
 *  Miles follow HandyRides: haversine x 1.2. */
import type { Leg, Scenario, Trips } from './types';

function splitCSV(text: string): { head: string[]; rows: string[][] } {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim().length);
  const split = (l: string) => {   // handles quoted fields, which HandyRides files rarely use
    if (!l.includes('"')) return l.split(',');
    const out: string[] = []; let cur = '', q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out;
  };
  return { head: split(lines[0]).map(h => h.trim()), rows: lines.slice(1).map(split) };
}
const col = (head: string[], ...names: string[]) => { for (const n of names) { const i = head.findIndex(h => h.toLowerCase() === n.toLowerCase()); if (i >= 0) return i; } return -1; };
const havMi = (a: number, b: number, c: number, d: number) => {
  const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(x)) * 0.621371;
};

export interface HRMeta { name: string; capacity: number; mph: number; plannedFleet?: number; city?: string }

export function scenarioFromHandyRides(vopText: string, bobText: string | null, m: HRMeta): Scenario {
  const V = splitCSV(vopText); const H = V.head;
  const iv = col(H, 'veh'), iq = col(H, 'seq'), ila = col(H, 'Lat'), ilo = col(H, 'Lng', 'Lon'), it = col(H, 'Time'), io = col(H, 'Occ'), ity = col(H, 'Type'),
    ig = col(H, 'Group'), is = col(H, 'Seg'), ir = col(H, 'Riders');
  if ([iv, ila, ilo, it, ity].some(i => i < 0)) throw new Error('This does not look like a HandyRides VOP_LONG.csv (needs veh, Lat, Lng, Time, Type).');
  // ---- BoB (optional) ----
  let nTrips = 0; const T: Trips = { name: [], age: [], female: [], tier: [], o: [], d: [], school: [], pav: [], req: [], pick: [], drop: [], veh: [], olat: [], olon: [], dlat: [], dlon: [] };
  const idOf = new Map<string, number>();   // RiderID -> BoB row (HandyRides v0.15.3 lists riders by RiderID)
  if (bobText) {
    const B = splitCSV(bobText); const h = B.head;
    const a = col(h, 'oLat'), b = col(h, 'oLng', 'oLon'), c = col(h, 'oTime'), d = col(h, 'dLat'), e = col(h, 'dLng', 'dLon'), p = col(h, 'Prob AV');
    if ([a, b, c, d, e].some(i => i < 0)) throw new Error('The BoB file needs oLat, oLng, oTime, dLat and dLng columns.');
    const ri = col(h, 'RiderID'); if (ri >= 0) B.rows.forEach((r, k) => idOf.set(r[ri].trim(), k));
    B.rows.forEach((r, k) => {
      T.name.push(`Trip ${k + 1}`); T.olat.push(+r[a]); T.olon.push(+r[b]); T.req.push(Math.round(+r[c] * 60)); T.dlat.push(+r[d]); T.dlon.push(+r[e]);
      T.pav!.push(p >= 0 ? +r[p] : -1);
    });
    nTrips = B.rows.length;
  }
  // ---- vehicles and legs ----
  const byVeh = new Map<string, string[][]>();
  for (const r of V.rows) { const k = r[iv]; if (!byVeh.has(k)) byVeh.set(k, []); byVeh.get(k)!.push(r); }
  const vehIds = [...byVeh.keys()].sort((x, y) => +x - +y); const legs: Leg[] = []; let maxRider = 0;
  let occMi = 0, emptyMi = 0; const groups = new Set<string>();
  vehIds.forEach((id, v) => {
    const rows = byVeh.get(id)!.sort((x, y) => (iq >= 0 ? +x[iq] - +y[iq] : 0));
    for (let k = 0; k + 1 < rows.length; k++) {
      const A = rows[k], Bp = rows[k + 1]; const ty = A[ity];
      if (ty !== Bp[ity] || (ty !== 'service' && ty !== 'empty')) continue;
      if (ig >= 0 && (A[ig] !== Bp[ig] || A[is] !== Bp[is])) continue;
      const t0 = +A[it] * 60, t1 = +Bp[it] * 60; if (t1 < t0) continue;
      const la0 = +A[ila], lo0 = +A[ilo], la1 = +Bp[ila], lo1 = +Bp[ilo];
      if (t1 === t0 && la0 === la1 && lo0 === lo1) continue;
      // riders: RiderIDs (v0.15.3) when the BoB has them, otherwise 1-based BoB row numbers (v0.5.x)
      const riders = ty === 'service' && ir >= 0 && A[ir] ? A[ir].split('|').map(x => { x = x.trim(); const k = idOf.get(x); return k !== undefined ? k : /^\d+$/.test(x) ? +x - 1 : -1; }).filter(x => x >= 0) : [];
      riders.forEach(r => { if (r + 1 > maxRider) maxRider = r + 1; });
      const mi = 1.2 * havMi(la0, lo0, la1, lo1);
      if (ty === 'service') { occMi += mi; if (ig >= 0) groups.add(A[ig]); } else emptyMi += mi;
      // occupancy from the riders list when present, else from Occ
      legs.push([v, Math.round(t0), Math.round(t1), la0, lo0, la1, lo1, ty === 'service' ? 1 : 0, riders]);
    }
  });
  // riders referenced but no BoB: placeholder trips
  for (let k = nTrips; k < maxRider; k++) { T.name.push(`Rider ${k + 1}`); T.olat.push(NaN); T.olon.push(NaN); T.req.push(-1); T.dlat.push(NaN); T.dlon.push(NaN); T.pav!.push(-1); }
  const n = Math.max(nTrips, maxRider);
  for (let k = 0; k < n; k++) { T.age.push(-1); T.female.push(-1); T.tier.push(0); T.o.push(''); T.d.push(''); T.school.push(''); T.pick.push(-1); T.drop.push(-1); T.veh.push(-1); }
  for (const l of legs) for (const r of l[8]) if (r >= 0) {
    if (T.pick[r] < 0 || l[1] < T.pick[r]) { T.pick[r] = l[1]; T.veh[r] = l[0]; }
    if (l[2] > T.drop[r]) T.drop[r] = l[2];
  }
  // ---- stats ----
  const served = T.pick.filter(x => x >= 0).length; const fleet = vehIds.length;
  const waits = T.pick.map((p, k) => (p >= 0 && T.req[k] >= 0 ? (p - T.req[k]) / 60 : NaN)).filter(x => !isNaN(x)).sort((a, b) => a - b);
  const busy = new Array(288).fill(0).map(() => new Set<number>());
  for (const l of legs) for (let s = Math.max(0, Math.floor(l[1] / 300)); s <= Math.min(287, Math.floor(l[2] / 300)); s++) busy[s].add(l[0]);
  const hr = (xs: number[]) => { const h = new Array(24).fill(0); xs.forEach(x => { if (x >= 0) h[Math.floor(x / 3600) % 24]++; }); return h; };
  const occH: Record<string, number> = {};
  for (const l of legs) { const k = String(l[7] ? l[8].length : 0); occH[k] = (occH[k] ?? 0) + (l[2] - l[1]) / 3600; }
  let la = 0, lo = 0, c = 0; for (const l of legs) { if (!isNaN(l[3])) { la += l[3]; lo += l[4]; c++; } }
  return {
    meta: { fleet, source: 'handyrides', city: m.city, stage: m.name, center: [lo / c, la / c],
      params: { speed_mph: m.mph, capacity: m.capacity, circuity: 0.2, dwell_s: 0, window_min: 0, cell_mi: 0, max_wait_min: 15 } },
    trips: T, legs,
    stats: { trips: n, served, unserved: n - served, served_share: n ? served / n : 0, groups: groups.size, groups_served: groups.size,
      avo: groups.size ? served / groups.size : 0, trips_per_vehicle: fleet ? served / fleet : 0, vehicle_miles_occupied: occMi, vehicle_miles_deadhead: emptyMi,
      passenger_miles: 0, deadhead_share: emptyMi / Math.max(occMi + emptyMi, 1e-9), avg_wait_min: waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : 0,
      p95_wait_min: waits.length ? waits[Math.floor(0.95 * (waits.length - 1))] : 0, peak_vehicles_busy: Math.max(...busy.map(s => s.size)),
      vehicles_busy_5min: busy.map(s => s.size), hourly_requests: hr(T.req), hourly_served: hr(T.pick), occupancy_hours: occH,
      by_tier: { '0': { trips: n, served } }, handyrides: { planned_fleet: m.plannedFleet ?? null } } as never,
  } as Scenario;
}
