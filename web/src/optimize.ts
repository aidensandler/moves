/** Fewest cars at full satisfaction.
 *  Every ride keeps its promised pickup and drop-off times; riders the plan left unserved get a direct ride at their
 *  requested time. A "job" is one run of loaded legs (a pickup through its last drop-off). Jobs are taken in time order and each goes to
 *  the nearest free car that can reach the pickup in time (best fit, which keeps empty driving low); only when no car
 *  can, a new car leaves the depot. Between jobs a car waits at its last stop, or returns to the depot when the gap is
 *  long enough for the round trip plus 10 minutes. Cars that are never needed stay parked all day. */
import type { Leg, Scenario } from './types';
import { miles } from './fleet';

export interface FleetPlan { sc: Scenario; planned: number; usedAsSimulated: number; used: number; added: number; jobs: number; peak: number; depotReturns: number; servedAll: number; keptSimulated?: boolean }
interface Job { t0: number; t1: number; la0: number; lo0: number; la1: number; lo1: number; legs: Leg[] }

export function optimizeFleet(sc: Scenario, depots: { lat: number; lon: number }[], serveAll = true): FleetPlan {
  const vel = sc.meta.params.speed_mph / 3600, dwell = sc.meta.params.dwell_s ?? 30; const T = sc.trips;
  // ---- jobs from the simulated plan (runs of loaded legs) ----
  const byV = new Map<number, Leg[]>(); for (const l of sc.legs) (byV.get(l[0]) ?? byV.set(l[0], []).get(l[0])!).push(l);
  const jobs: Job[] = []; let usedAsSimulated = 0;
  for (const ls of byV.values()) {
    ls.sort((a, b) => a[1] - b[1]); let cur: Leg[] = []; let any = false;
    const flush = () => { if (cur.length) { const a = cur[0], z = cur[cur.length - 1]; jobs.push({ t0: a[1], t1: z[2], la0: a[3], lo0: a[4], la1: z[5], lo1: z[6], legs: cur }); any = true; } cur = []; };
    for (const l of ls) {
      if (!l[7] || !l[8].length) { flush(); continue; }
      const p = cur[cur.length - 1];
      if (p && (l[1] - p[2] > 600 || Math.abs(l[3] - p[5]) + Math.abs(l[4] - p[6]) > 1e-4)) flush();
      cur.push(l);
    }
    flush(); if (any) usedAsSimulated++;
  }
  // ---- riders the plan did not serve: a direct ride at the requested time ----
  const trips: typeof T = JSON.parse(JSON.stringify(T)); let added = 0;
  for (let r = 0; r < T.req.length; r++) {
    if (!serveAll || T.pick[r] >= 0 || T.req[r] < 0 || isNaN(T.olat[r]) || isNaN(T.dlat[r])) continue;
    const dur = Math.max(60, miles(T.olat[r], T.olon[r], T.dlat[r], T.dlon[r]) / vel);
    const l: Leg = [-1, T.req[r] + dwell, Math.round(T.req[r] + dwell + dur), T.olat[r], T.olon[r], T.dlat[r], T.dlon[r], 1, [r]];
    jobs.push({ t0: l[1], t1: l[2], la0: l[3], lo0: l[4], la1: l[5], lo1: l[6], legs: [l] }); trips.pick[r] = T.req[r]; trips.drop[r] = l[2]; added++;
  }
  jobs.sort((a, b) => a.t0 - b.t0);
  // ---- assign jobs to cars: best fit among free cars, new car from the depot otherwise ----
  type Car = { free: number; la: number; lo: number; depot: number; jobs: Job[] };
  const cars: Car[] = []; const heap: number[] = [];   // min-heap of car indexes by free time (busy cars)
  const up = (i: number) => { while (i > 0) { const p = (i - 1) >> 1; if (cars[heap[p]].free <= cars[heap[i]].free) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const down = (i: number) => { for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < heap.length && cars[heap[a]].free < cars[heap[m]].free) m = a; if (b < heap.length && cars[heap[b]].free < cars[heap[m]].free) m = b; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } };
  const pool = new Map<string, Set<number>>();   // free cars by 1-mile grid cell
  const cell = (la: number, lo: number) => [Math.floor(la * 69), Math.floor(lo * 53)];
  const addPool = (c: number) => { const [a, b] = cell(cars[c].la, cars[c].lo); const k = `${a},${b}`; (pool.get(k) ?? pool.set(k, new Set()).get(k)!).add(c); };
  const delPool = (c: number) => { const [a, b] = cell(cars[c].la, cars[c].lo); pool.get(`${a},${b}`)?.delete(c); };
  const nearestDepot = (la: number, lo: number) => { let b = 0, bd = Infinity; depots.forEach((d, j) => { const x = miles(la, lo, d.lat, d.lon); if (x < bd) { bd = x; b = j; } }); return b; };
  for (const j of jobs) {
    while (heap.length && cars[heap[0]].free <= j.t0) { const c = heap[0]; heap[0] = heap[heap.length - 1]; heap.pop(); if (heap.length) down(0); addPool(c); }
    const [ca, cb] = cell(j.la0, j.lo0); let best = -1, bt = Infinity;
    for (let ring = 0; ring <= 10 && (best < 0 || ring <= 2); ring++) {
      for (let x = ca - ring; x <= ca + ring; x++) for (let y = cb - ring; y <= cb + ring; y++) {
        if (Math.max(Math.abs(x - ca), Math.abs(y - cb)) !== ring) continue;
        for (const c of pool.get(`${x},${y}`) ?? []) {
          const tt = miles(cars[c].la, cars[c].lo, j.la0, j.lo0) / vel;
          if (cars[c].free + dwell + tt <= j.t0 && tt < bt) { bt = tt; best = c; }
        }
      }
    }
    if (best < 0) { const d = nearestDepot(j.la0, j.lo0); cars.push({ free: j.t1, la: j.la1, lo: j.lo1, depot: d, jobs: [j] }); heap.push(cars.length - 1); up(heap.length - 1); continue; }
    delPool(best); const c = cars[best]; c.jobs.push(j); c.free = j.t1; c.la = j.la1; c.lo = j.lo1; heap.push(best); up(heap.length - 1);
  }
  // ---- legs: depot out, jobs, waits or depot returns, depot back; unused cars stay parked ----
  const total = Math.max(sc.meta.fleet, cars.length); const slots = depots.map(() => 0); const legs: Leg[] = []; let returns = 0;
  const slotOf = (d: number) => { const n = slots[d]++; return [depots[d].lat + Math.floor(n / 16) * 0.0003, depots[d].lon + (n % 16) * 0.00024]; };
  const rv = new Map<number, number>();
  cars.forEach((c, v) => {
    const [sla, slo] = slotOf(c.depot); let la = sla, lo = slo, free = -Infinity;
    const drive = (t1: number, la1: number, lo1: number) => { const tt = miles(la, lo, la1, lo1) / vel; if (tt > 1) legs.push([v, Math.round(t1 - tt), Math.round(t1), la, lo, la1, lo1, 0, []]); la = la1; lo = lo1; };
    c.jobs.forEach((j, k) => {
      if (k > 0) {
        const home = miles(la, lo, sla, slo) / vel + miles(sla, slo, j.la0, j.lo0) / vel;
        if (j.t0 - free > home + 600) {   // gap covers the round trip plus 10 minutes: wait at the depot, not on the street
          const tt = miles(la, lo, sla, slo) / vel; legs.push([v, Math.round(free + dwell), Math.round(free + dwell + tt), la, lo, sla, slo, 0, []]); la = sla; lo = slo; returns++;
        }
      }
      drive(j.t0, j.la0, j.lo0);
      for (const l of j.legs) { legs.push([v, l[1], l[2], l[3], l[4], l[5], l[6], 1, l[8]]); for (const r of l[8]) { rv.set(r, v); } }
      la = j.la1; lo = j.lo1; free = j.t1;
    });
    const tt = miles(la, lo, sla, slo) / vel; legs.push([v, Math.round(free + dwell), Math.round(free + dwell + tt), la, lo, sla, slo, 0, []]);
  });
  for (let v = cars.length; v < total; v++) { const d = v % depots.length; const [la, lo] = slotOf(d); legs.push([v, 0, 0, la, lo, la, lo, 0, []]); }
  for (const [r, v] of rv) trips.veh[r] = v;
  // cars on the road at once
  const ev: [number, number][] = []; for (const c of cars) { const a = c.jobs[0].t0, z = c.jobs[c.jobs.length - 1].t1; ev.push([a, 1], [z, -1]); }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let now = 0, peak = 0; for (const [, d] of ev) { now += d; peak = Math.max(peak, now); }
  const servedAll = trips.pick.filter((p, r) => p >= 0 && T.req[r] >= 0).length / Math.max(1, T.req.filter(x => x >= 0).length);
  const res: FleetPlan = { sc: { ...sc, legs, trips, meta: { ...sc.meta, fleet: total } }, planned: sc.meta.fleet, usedAsSimulated, used: cars.length, added, jobs: jobs.length, peak, depotReturns: returns, servedAll };
  // the quick chaining is a heuristic: if it needs more cars than the simulated plan for the same riders, keep the simulated assignment
  if (!serveAll && cars.length > usedAsSimulated) return { ...res, sc, used: usedAsSimulated, peak: Math.min(peak, usedAsSimulated), depotReturns: 0, keptSimulated: true };
  return res;
}
