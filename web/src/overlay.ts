/** What the map draws on top of the fleet: a car's remaining route and stops, or a ride offer (old vs new route). */
import type { Scenario } from './types';
import { Fleet, fmtTime } from './fleet';
import { currentPlan, type Offer, type Timed } from './plan';
import { roads, along } from './roads';

export interface OverlayStop { lat: number; lon: number; n: number; kind: 'pick' | 'drop' | 'both' | 'you'; title: string }
export interface Overlay { lines: { coords: [number, number][]; kind: 'sel' | 'old' | 'new' }[]; stops: OverlayStop[] }

const who = (sc: Scenario, rs: number[]) => rs.map(r => (r < 0 ? 'You' : sc.trips.name[r])).join(', ');
function stopsOf(sc: Scenario, stops: { lat: number; lon: number; t: number; pick: number[]; drop: number[] }[], maxN: number): OverlayStop[] {
  return stops.slice(0, maxN).map((s, i) => {
    const you = [...s.pick, ...s.drop].some(r => r < 0 || sc.trips.tier[r] === 9);
    const kind = you ? 'you' : s.pick.length && s.drop.length ? 'both' : s.pick.length ? 'pick' : 'drop';
    const parts = [s.pick.length ? `pick up ${who(sc, s.pick)}` : '', s.drop.length ? `drop off ${who(sc, s.drop)}` : ''].filter(Boolean).join('; ');
    return { lat: s.lat, lon: s.lon, n: i + 1, kind, title: `${i + 1}. ${fmtTime(s.t)}: ${parts}` };
  });
}
/** Join points with road paths where available (requesting the missing ones), straight segments otherwise. */
function onRoads(pts: [number, number][], pri: number): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]; const p = roads.get(a[1], a[0], b[1], b[0], pri);
    if (p) out.push(...p.c.slice(1)); else out.push(b);
  }
  return out;
}
/** Remaining route of car v from time t: its position, then the next stops (up to 8 or 90 minutes ahead). */
export function carOverlay(sc: Scenario, fleet: Fleet, v: number, t: number): Overlay {
  const p = currentPlan(fleet, v, t); const st = p.stops.filter((s, i) => i < 8 && s.t < t + 5400);
  // the leg in progress: the rest of its road path from the car's position
  const now = fleet.at(t)[v]; let head: [number, number][] = [[p.lon, p.lat]];
  const l = now.leg;
  if (l) {
    const rp = roads.get(l[3], l[4], l[5], l[6], 6);
    if (rp) { const f = (t - l[1]) / Math.max(l[2] - l[1], 1); const q = along(rp, f); const L = rp.cum[rp.cum.length - 1] * f;
      head = [[q.lon, q.lat], ...rp.c.filter((_, i) => rp.cum[i] > L)]; }
  }
  const rest = st.length ? onRoads([head[head.length - 1], ...st.map(s => [s.lon, s.lat] as [number, number])], 5) : [];
  const coords: [number, number][] = [...head, ...rest.slice(1)];
  return { lines: st.length ? [{ coords, kind: 'sel' }] : [], stops: stopsOf(sc, st, 8) };
}
export function offerOverlay(sc: Scenario, o: Offer, startLat: number, startLon: number): Overlay {
  const end = (tp: Timed) => { const k = tp.stops.findIndex(s => s.drop.some(r => r < 0)); return k < 0 ? Math.min(tp.stops.length, 6) : k + 2; };
  const line = (tp: Timed, n: number): [number, number][] => onRoads([[startLon, startLat], ...tp.stops.slice(0, n).map(s => [s.lon, s.lat] as [number, number])], 7);
  const nNew = end(o.plan); const nOld = Math.min(o.before.stops.length, Math.max(nNew - 2, 1));
  return { lines: [{ coords: line(o.before, nOld), kind: 'old' }, { coords: line(o.plan, nNew), kind: 'new' }], stops: stopsOf(sc, o.plan.stops, nNew) };
}
