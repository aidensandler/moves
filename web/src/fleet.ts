import type { Leg, Scenario, VehicleState, Filters } from './types';
import { roads, along } from './roads';

export interface RiderInfo { pickT: number; pLat: number; pLon: number; dropT: number; dLat: number; dLon: number }

export class Fleet {
  byVeh: Leg[][]; n: number;
  depots: { lat: number; lon: number; cars: number }[] = [];
  /** set by the map: look up (never request) road paths when computing positions */
  useRoads = false;
  constructor(public sc: Scenario) {
    this.n = sc.meta.fleet;
    this.byVeh = Array.from({ length: this.n }, () => []);
    for (const l of sc.legs) this.byVeh[l[0]].push(l);
    for (const ls of this.byVeh) ls.sort((a, b) => a[1] - b[1]);
    this.addDepots(sc);
  }
  /** Cars start and end the day at fleet depots: 1 to 4 depots at the centres of where cars begin their day (k-means),
   *  with parked cars in rows in each depot lot. An empty leg drives from the depot to the first pickup and back after
   *  the last drop-off. These legs are drawn only; the scenario's statistics are unchanged. */
  private addDepots(sc: Scenario) {
    const firsts = this.byVeh.map(ls => ls[0]).filter(Boolean); if (!firsts.length) return;
    const k = Math.min(4, Math.max(1, Math.round(this.n / 500)));
    let C = firsts.filter((_, i) => i % Math.max(1, Math.floor(firsts.length / k)) === 0).slice(0, k).map(l => [l[3], l[4]]);
    for (let it = 0; it < 12; it++) {
      const s = C.map(() => [0, 0, 0]);
      for (const l of firsts) { const j = nearest(C, l[3], l[4]); s[j][0] += l[3]; s[j][1] += l[4]; s[j][2]++; }
      C = C.map((c, j) => (s[j][2] ? [s[j][0] / s[j][2], s[j][1] / s[j][2]] : c));
    }
    const slots = C.map(() => 0); const vel = sc.meta.params.speed_mph / 3600;
    this.depots = C.map(c => ({ lat: c[0], lon: c[1], cars: 0 }));
    this.byVeh.forEach((ls, v) => {
      if (!ls.length) return; const f = ls[0], last = ls[ls.length - 1]; const j = nearest(C, f[3], f[4]); const n = slots[j]++; this.depots[j].cars++;
      const lat = C[j][0] + Math.floor(n / 16) * 0.0003, lon = C[j][1] + (n % 16) * 0.00024;   // rows of 16 parking spaces
      const out = miles(lat, lon, f[3], f[4]) / vel, back = miles(last[5], last[6], lat, lon) / vel;
      ls.unshift([v, Math.round(f[1] - out), f[1], lat, lon, f[3], f[4], 0, []]);
      ls.push([v, last[2] + 120, Math.round(last[2] + 120 + back), last[5], last[6], lat, lon, 0, []]);
    });
  }
  /** Position and passengers of every vehicle at time t (seconds after midnight). */
  at(t: number): VehicleState[] {
    const out: VehicleState[] = [];
    for (let v = 0; v < this.n; v++) {
      const ls = this.byVeh[v];
      if (!ls.length) { out.push({ v, lat: NaN, lon: NaN, riders: [], moving: false, leg: null }); continue; }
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
    m = new Map();
    for (const l of this.byVeh[v]) {
      if (!l[7]) continue;
      for (const r of l[8]) {
        const x = m.get(r);
        if (!x) m.set(r, { pickT: l[1], pLat: l[3], pLon: l[4], dropT: l[2], dLat: l[5], dLon: l[6] });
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
