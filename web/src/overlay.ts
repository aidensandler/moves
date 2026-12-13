/** What the map draws on top of the fleet: a car's remaining route and stops, or a ride offer (old vs new route). */
import type { Scenario } from './types';
import { Fleet, fmtTime } from './fleet';
import { currentPlan, type Offer, type Timed } from './plan';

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
/** Remaining route of car v from time t: its position, then the next stops (up to 8 or 90 minutes ahead). */
export function carOverlay(sc: Scenario, fleet: Fleet, v: number, t: number): Overlay {
  const p = currentPlan(fleet, v, t); const st = p.stops.filter((s, i) => i < 8 && s.t < t + 5400);
  const coords: [number, number][] = [[p.lon, p.lat], ...st.map(s => [s.lon, s.lat] as [number, number])];
  return { lines: st.length ? [{ coords, kind: 'sel' }] : [], stops: stopsOf(sc, st, 8) };
}
export function offerOverlay(sc: Scenario, o: Offer, startLat: number, startLon: number): Overlay {
  const end = (tp: Timed) => { const k = tp.stops.findIndex(s => s.drop.some(r => r < 0)); return k < 0 ? Math.min(tp.stops.length, 6) : k + 2; };
  const line = (tp: Timed, n: number): [number, number][] => [[startLon, startLat], ...tp.stops.slice(0, n).map(s => [s.lon, s.lat] as [number, number])];
  const nNew = end(o.plan); const nOld = Math.min(o.before.stops.length, Math.max(nNew - 2, 1));
  return { lines: [{ coords: line(o.before, nOld), kind: 'old' }, { coords: line(o.plan, nNew), kind: 'new' }], stops: stopsOf(sc, o.plan.stops, nNew) };
}
