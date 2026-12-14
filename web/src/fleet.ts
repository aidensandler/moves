import type { Leg, Scenario, VehicleState, Filters } from './types';
import { roads, along } from './roads';

export interface RiderInfo { pickT: number; pLat: number; pLon: number; dropT: number; dLat: number; dLon: number }

export class Fleet {
  byVeh: Leg[][]; n: number;
  depots: { lat: number; lon: number; cars: number }[] = [];
  /** set by the map: look up (never request) road paths when computing positions */
  useRoads = false;
  constructor(public sc: Scenario, depots?: { lat: number; lon: number }[]) {
    this.n = sc.meta.fleet;
    this.byVeh = Array.from({ length: this.n }, () => []);
    for (const l of sc.legs) this.byVeh[l[0]].push(l);
    for (const ls of this.byVeh) ls.sort((a, b) => a[1] - b[1]);
    if (depots) this.depots = depots.map(d => ({ ...d, cars: 0 }));   // a plan that already includes its depot legs
    else this.addDepots(sc);
  }
  /** Fewest cars and fleet depots.
   *  1. Each car's day is cut into blocks of back-to-back work (legs less than 15 minutes apart), dropping the empty
   *     repositioning legs at either end.
   *  2. Blocks are chained, in start order, onto as few cars as possible: a block goes to the car that can reach its first
   *     pickup in time with the least time to spare; if none can, another car leaves the depot. The number of cars this
   *     needs is minFleet; the rest of the fleet stays parked in the depot all day.
   *  3. Cars start and end the day at 1 to 4 depots (k-means of where blocks begin), parked in rows. A car with at least
   *     30 minutes to spare between blocks goes back to its depot to wait.
   *  Trip times are unchanged; the drawn empty legs differ from the simulation's, so its statistics are left as they are. */
  minFleet = 0;
  private home: { lat: number; lon: number }[] = [];
  private addDepots(sc: Scenario) {
    const vel = sc.meta.params.speed_mph / 3600; const GAP = 900;
    type Block = { legs: Leg[]; t0: number; t1: number; a: [number, number]; b: [number, number] };
    const blocks: Block[] = [];
    for (const ls of this.byVeh) {
      let cur: Leg[] = [];
      const flush = () => {
        while (cur.length && !cur[0][7]) cur.shift(); while (cur.length && !cur[cur.length - 1][7]) cur.pop();
        if (cur.length) blocks.push({ legs: cur, t0: cur[0][1], t1: cur[cur.length - 1][2], a: [cur[0][3], cur[0][4]], b: [cur[cur.length - 1][5], cur[cur.length - 1][6]] });
        cur = [];
      };
      for (const l of ls) { if (cur.length && l[1] - cur[cur.length - 1][2] > GAP) flush(); cur.push(l); }
      flush();
    }
    if (!blocks.length) return;
    blocks.sort((x, y) => x.t0 - y.t0);
    // depots: k-means of block starts
    const k = sc.meta.depotAt ? 1 : Math.min(4, Math.max(1, Math.round(this.n / 500)));
    let C = sc.meta.depotAt ? [[sc.meta.depotAt[0], sc.meta.depotAt[1]]] : blocks.filter((_, i) => i % Math.max(1, Math.floor(blocks.length / k)) === 0).slice(0, k).map(b => [b.a[0], b.a[1]]);
    for (let it = 0; it < (sc.meta.depotAt ? 0 : 12); it++) {   // HandyRides' depot is used as given
      const s = C.map(() => [0, 0, 0]);
      for (const b of blocks) { const j = nearest(C, b.a[0], b.a[1]); s[j][0] += b.a[0]; s[j][1] += b.a[1]; s[j][2]++; }
      C = C.map((c, j) => (s[j][2] ? [s[j][0] / s[j][2], s[j][1] / s[j][2]] : c));
    }
    // chain blocks onto as few cars as possible
    const cars: { free: number; pos: [number, number]; blocks: Block[] }[] = [];
    const dt = (p: [number, number], q: [number, number]) => miles(p[0], p[1], q[0], q[1]) / vel;
    for (const b of blocks) {
      let best = -1, slack = Infinity;
      for (let c = 0; c < cars.length; c++) { const ready = cars[c].free + dt(cars[c].pos, b.a); const sl = b.t0 - ready; if (sl >= 0 && sl < slack) { slack = sl; best = c; } }
      if (best < 0) { cars.push({ free: -Infinity, pos: b.a, blocks: [] }); best = cars.length - 1; }
      const c = cars[best]; c.blocks.push(b); c.free = b.t1; c.pos = b.b;
    }
    this.minFleet = cars.length;
    // rebuild every car's day: depot -> blocks (back to the depot in long gaps) -> depot; spare cars stay parked
    const slots = C.map(() => 0); this.depots = C.map(c => ({ lat: c[0], lon: c[1], cars: 0 }));
    const slot = (j: number) => { const n = slots[j]++; this.depots[j].cars++; return { lat: C[j][0] + Math.floor(n / 16) * 0.0003, lon: C[j][1] + (n % 16) * 0.00024 }; };
    const nv = Math.max(this.n, cars.length); this.byVeh = Array.from({ length: nv }, () => []); this.home = [];
    cars.forEach((car, v) => {
      const j = nearest(C, car.blocks[0].a[0], car.blocks[0].a[1]); const h = slot(j); this.home[v] = h; const H: [number, number] = [h.lat, h.lon];
      const out: Leg[] = []; let pos = H; let free = -Infinity;
      for (const b of car.blocks) {
        const direct = dt(pos, b.a);
        if (pos !== H && b.t0 - free > dt(pos, H) + dt(H, b.a) + 1800) {   // long gap: wait in the depot
          out.push([v, Math.round(free + 60), Math.round(free + 60 + dt(pos, H)), pos[0], pos[1], H[0], H[1], 0, []]); pos = H;
        }
        const go = dt(pos, b.a);
        if (go > 1) out.push([v, Math.round(b.t0 - go), b.t0, pos[0], pos[1], b.a[0], b.a[1], 0, []]);
        void direct;
        for (const l of b.legs) out.push([v, l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8]]);
        pos = b.b; free = b.t1;
      }
      out.push([v, Math.round(free + 120), Math.round(free + 120 + dt(pos, H)), pos[0], pos[1], H[0], H[1], 0, []]);
      this.byVeh[v] = out;
    });
    for (let v = cars.length; v < nv; v++) this.home[v] = slot(v % C.length);   // spare cars: parked all day
    this.n = nv;
  }
  /** Position and passengers of every vehicle at time t (seconds after midnight). */
  at(t: number): VehicleState[] {
    const out: VehicleState[] = [];
    for (let v = 0; v < this.n; v++) {
      const ls = this.byVeh[v];
      if (!ls.length) { const h = this.home[v]; out.push({ v, lat: h ? h.lat : NaN, lon: h ? h.lon : NaN, riders: [], moving: false, leg: null, bearing: 0 }); continue; }
      let lo = 0, hi = ls.length - 1, k = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (ls[m][1] <= t) { k = m; lo = m + 1; } else hi = m - 1; }
      if (k < 0) { const l = ls[0]; out.push({ v, lat: l[3], lon: l[4], riders: [], moving: false, leg: null, bearing: 0 }); continue; }   // in the depot lot, facing north
      const l = ls[k];
      if (t <= l[2]) {
        const f = l[2] > l[1] ? (t - l[1]) / (l[2] - l[1]) : 1;
        // follow the road path when one has been fetched (see roads.ts); otherwise a straight line
        const p = this.useRoads ? roads.peek(l[3], l[4], l[5], l[6]) : null;
        if (p) { const q = along(p, f); out.push({ v, lat: q.lat, lon: q.lon, riders: l[8], moving: true, leg: l, bearing: q.bearing }); }
        else out.push({ v, lat: l[3] + (l[5] - l[3]) * f, lon: l[4] + (l[6] - l[4]) * f, riders: l[8], moving: true, leg: l });
      } else {
        // between legs: parked (dwelling at a stop or waiting for the next pickup)
        out.push({ v, lat: l[5], lon: l[6], riders: [], moving: false, leg: null, ...(k === ls.length - 1 ? { bearing: 0 } : {}) });
      }
    }
    return out;
  }
  /** Schedule of one vehicle from time t onwards. */
  upcoming(v: number, t: number, max = 6): Leg[] { return this.byVeh[v].filter(l => l[2] >= t).slice(0, max); }
  add(l: Leg) { this.byVeh[l[0]].push(l); this.byVeh[l[0]].sort((a, b) => a[1] - b[1]); this.info.delete(l[0]); }
  private info = new Map<number, Map<number, RiderInfo>>();
  /** For every rider a vehicle carries: where and when it picks them up and drops them off (read from its legs). */
  riderInfo(v: number): Map<number, RiderInfo> {
    let m = this.info.get(v);
    if (m) return m;
    m = new Map(); const dwell = this.sc.meta.params.dwell_s ?? 0;
    for (const l of this.byVeh[v]) {
      if (!l[7]) continue;
      for (const r of l[8]) {
        const x = m.get(r);
        // pickup = when the car arrives at the stop; its loaded leg leaves one dwell later
        if (!x) m.set(r, { pickT: l[1] - dwell, pLat: l[3], pLon: l[4], dropT: l[2], dLat: l[5], dLon: l[6] });
        else if (l[2] >= x.dropT) { x.dropT = l[2]; x.dLat = l[5]; x.dLon = l[6]; }
      }
    }
    this.info.set(v, m); return m;
  }
  /** Keep a vehicle's day up to time t (cutting the leg in progress) and replace the rest with new legs. */
  replaceFuture(v: number, t: number, legs: Leg[]) {
    const keep: Leg[] = [];
    for (const l of this.byVeh[v]) {
      if (l[2] <= t) keep.push(l);
      else if (l[1] < t) {
        const f = (t - l[1]) / Math.max(l[2] - l[1], 1);
        keep.push([v, l[1], Math.round(t), l[3], l[4], l[3] + (l[5] - l[3]) * f, l[4] + (l[6] - l[4]) * f, l[7], l[8]]);
      }
    }
    this.byVeh[v] = [...keep, ...legs].sort((a, b) => a[1] - b[1]); this.info.delete(v);
  }
}

export function matches(s: VehicleState, f: Filters, sc: Scenario): boolean {
  const occ = s.riders.length;
  if (occ === 0) return f.showIdle && f.occMin === 0 && f.gender === 'any' && f.age === 'all' && !f.childrenOnly;
  if (occ < f.occMin || occ > f.occMax) return false;
  const T = sc.trips;
  if (f.childrenOnly && !s.riders.every(r => T.age[r] < 18 || T.tier[r] === 1)) return false;
  if (f.gender !== 'any' && !s.riders.some(r => (T.female[r] === 1) === (f.gender === 'female'))) return false;
  if (f.age !== 'all' && !s.riders.some(r => ageGroup(T.age[r]) === f.age)) return false;
  return true;
}
export const ageGroup = (a: number) => (a < 0 ? 'unknown' : a < 18 ? 'child' : a >= 65 ? 'senior' : 'adult');
/** Colour by who is on board: children-only rides are school-bus yellow. */
export type RideClass = 'idle' | 'child' | 'senior' | 'adult' | 'you' | 'occ1' | 'occ2' | 'occ3' | 'occ4';
export function rideClass(s: VehicleState, sc: Scenario): RideClass {
  if (!s.riders.length) return 'idle';
  const T = sc.trips;
  if (s.riders.some(r => T.tier[r] === 9)) return 'you';
  // the 2020 MOVES data has no ages, so report scenarios are coloured by how many riders share the car
  if (sc.meta.source === 'report' || sc.meta.source === 'handyrides') { const n = s.riders.length; return n >= 4 ? 'occ4' : (`occ${n}` as RideClass); }
  if (s.riders.every(r => T.age[r] < 18 || T.tier[r] === 1)) return 'child';  // school children (incl. 18-year-old seniors in high school)
  if (s.riders.some(r => T.age[r] >= 65)) return 'senior';
  return 'adult';
}
export const fmtTime = (t: number) => {
  const h = Math.floor(t / 3600) % 24, m = Math.floor((t % 3600) / 60);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`;
};
export const miles = (a: number, b: number, c: number, d: number) => 1.2 * Math.hypot((c - a) * 69, (d - b) * 53);
const nearest = (C: number[][], la: number, lo: number) => { let b = 0, bd = Infinity; C.forEach((c, j) => { const d = (c[0] - la) ** 2 + ((c[1] - lo) * 0.76) ** 2; if (d < bd) { bd = d; b = j; } }); return b; };

import { isSchoolRider } from './school';
/** A vehicle is drawn as a school bus only when every rider aboard is a school child on a school trip. */
export function isBusRide(s: VehicleState, sc: Scenario): boolean {
  return s.riders.length > 0 && s.riders.every(r => isSchoolRider(sc, r));
}
/** Compass heading of the leg a vehicle is driving (0 = north), or null when parked. */
export function heading(s: VehicleState): number | null {
  if (s.bearing !== undefined) return s.bearing;
  const l = s.leg; if (!l) return null;
  const dy = l[5] - l[3], dx = (l[6] - l[4]) * Math.cos((l[3] * Math.PI) / 180);
  return dx === 0 && dy === 0 ? null : (Math.atan2(dx, dy) * 180) / Math.PI;
}
