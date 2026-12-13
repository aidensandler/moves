/** How much time does the service save school children?  Morning trips to school only (6:00 to 9:30 a.m.).
 *  The fleet's time for each child is measured from the requested time to drop-off (wait + ride).
 *  It is compared with:
 *   - a conventional school bus: for each school, children are swept by direction from the school into buses of 48 seats,
 *     each bus visits its stops nearest-first starting from the farthest child, with 30 s per stop, at the same speed;
 *     a child's bus time is from boarding to arrival at school (time spent waiting at the bus stop is not counted);
 *   - a parent driving straight to school (1.2 x straight-line distance at the same speed). */
import type { Scenario } from './types';
import { miles } from './fleet';

export const SCHOOL_NAME = /\b(school|sch|elementary|elem|el|middle|ms|hs|shs|jhs|es|ps|academy|montessori|prep)\b/i;
/** A rider on a school trip who is a school child (synthetic data) or whose trip ends at a school (2020 data). */
export function isSchoolRider(sc: Scenario, r: number): boolean {
  const T = sc.trips; const src = sc.meta.source ?? 'synthetic';
  if (r < 0 || T.tier[r] === 9) return false;
  if (src === 'synthetic') return (T.age[r] < 18 || T.tier[r] === 1) && (T.o[r] === 'W' || T.d[r] === 'W');
  if (src === 'report') return SCHOOL_NAME.test(T.o[r]) || SCHOOL_NAME.test(T.d[r]);
  return false;
}
export interface SchoolSavings { n: number; schools: number; buses: number; moves: number; movesWait: number; movesRide: number; bus: number; car: number;
  saved: number; savedHours: number; shareFaster: number; hist: { bin: string; moves: number; bus: number }[] }

export function schoolSavings(sc: Scenario): SchoolSavings | null {
  const T = sc.trips; const src = sc.meta.source ?? 'synthetic'; const vel = sc.meta.params.speed_mph / 3600;
  const toSchool = (r: number) => (src === 'synthetic' ? T.d[r] === 'W' : SCHOOL_NAME.test(T.d[r]));
  const kids: number[] = [];
  for (let r = 0; r < T.req.length; r++)
    if (isSchoolRider(sc, r) && toSchool(r) && T.req[r] >= 6 * 3600 && T.req[r] <= 9.5 * 3600 && T.pick[r] >= 0 && T.drop[r] > 0 && !isNaN(T.olat[r])) kids.push(r);
  if (kids.length < 5) return null;
  // conventional school bus, one set of routes per school
  const bySchool = new Map<string, number[]>();
  for (const r of kids) { const k = src === 'synthetic' ? T.school[r] : `${T.d[r]}|${T.dlat[r].toFixed(3)}|${T.dlon[r].toFixed(3)}`; (bySchool.get(k) ?? bySchool.set(k, []).get(k)!).push(r); }
  const busT = new Map<number, number>(); let buses = 0;
  for (const rs of bySchool.values()) {
    const sla = rs.reduce((a, r) => a + T.dlat[r], 0) / rs.length, slo = rs.reduce((a, r) => a + T.dlon[r], 0) / rs.length;
    const ang = (r: number) => Math.atan2((T.olon[r] - slo) * Math.cos((sla * Math.PI) / 180), T.olat[r] - sla);
    const sorted = [...rs].sort((a, b) => ang(a) - ang(b));
    for (let k = 0; k < sorted.length; k += 48) {
      buses++; let left = sorted.slice(k, k + 48);
      // start at the child farthest from school, then nearest-next; children at the same spot share a stop
      left.sort((a, b) => miles(T.olat[b], T.olon[b], sla, slo) - miles(T.olat[a], T.olon[a], sla, slo));
      const route: number[][] = []; let cur = left.shift()!; route.push([cur]);
      while (left.length) {
        left.sort((a, b) => miles(T.olat[cur], T.olon[cur], T.olat[a], T.olon[a]) - miles(T.olat[cur], T.olon[cur], T.olat[b], T.olon[b]));
        const nx = left.shift()!;
        if (T.olat[nx] === T.olat[cur] && T.olon[nx] === T.olon[cur]) route[route.length - 1].push(nx); else { route.push([nx]); cur = nx; }
      }
      // time from each stop to school
      let tt = 0; const at: number[] = new Array(route.length).fill(0);
      for (let i = route.length - 1; i >= 0; i--) {
        const r = route[i][0]; const nxt = i === route.length - 1 ? null : route[i + 1][0];
        tt += (nxt === null ? miles(T.olat[r], T.olon[r], sla, slo) : miles(T.olat[r], T.olon[r], T.olat[nxt], T.olon[nxt])) / vel + (nxt === null ? 0 : 30);
        at[i] = tt;
      }
      route.forEach((stop, i) => stop.forEach(r => busT.set(r, at[i] / 60)));
    }
  }
  let sm = 0, sw = 0, sr = 0, sb = 0, scar = 0, faster = 0; const B = [0, 5, 10, 15, 20, 30, 45, 60, Infinity]; const hm = new Array(B.length - 1).fill(0), hb = new Array(B.length - 1).fill(0);
  const binOf = (x: number) => B.findIndex((b, i) => x >= b && x < B[i + 1]);
  for (const r of kids) {
    const w = Math.max(0, (T.pick[r] - T.req[r]) / 60), ride = (T.drop[r] - T.pick[r]) / 60, mv = w + ride, b = busT.get(r)!, car = miles(T.olat[r], T.olon[r], T.dlat[r], T.dlon[r]) / vel / 60;
    sm += mv; sw += w; sr += ride; sb += b; scar += car; if (mv < b) faster++;
    hm[binOf(mv)]++; hb[binOf(b)]++;
  }
  const n = kids.length;
  return { n, schools: bySchool.size, buses, moves: sm / n, movesWait: sw / n, movesRide: sr / n, bus: sb / n, car: scar / n, saved: (sb - sm) / n,
    savedHours: (sb - sm) / 60, shareFaster: faster / n,
    hist: B.slice(0, -1).map((b, i) => ({ bin: B[i + 1] === Infinity ? `${b}+` : `${b}–${B[i + 1]}`, moves: hm[i], bus: hb[i] })) };
}
