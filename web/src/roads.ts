/** Road paths for vehicle legs, fetched from an OSRM server and cached.
 *  The simulation times every leg from straight-line distance; this only changes the path drawn on the map, so a car
 *  follows the roads while keeping the leg's start and end times. Requests are batched (several legs chained into one
 *  route request) and throttled to about one per second, the usage policy of the public OSRM demo server. */
export const ROUTER = (import.meta as unknown as { env: Record<string, string> }).env?.VITE_OSRM_URL || 'https://router.project-osrm.org';

export interface Path { c: [number, number][]; cum: number[] }   // [lon, lat] points and cumulative length (degrees, scaled)
const key = (a: number, b: number, c: number, d: number) => `${a.toFixed(5)},${b.toFixed(5)}>${c.toFixed(5)},${d.toFixed(5)}`;

class RoadRouter {
  private cache = new Map<string, Path | 'fail'>();
  private queue: { k: string; a: [number, number]; b: [number, number]; pri: number }[] = [];
  private pending = new Set<string>(); private busy = false; private last = 0;
  private listeners = new Set<() => void>(); private disabled = false;
  onUpdate(f: () => void) { this.listeners.add(f); return () => this.listeners.delete(f); }
  /** Path for a leg if already fetched, without requesting it. */
  peek(lat0: number, lon0: number, lat1: number, lon1: number): Path | null {
    const c = this.cache.get(key(lat0, lon0, lat1, lon1)); return c && c !== 'fail' ? c : null;
  }
  /** Path for a leg if known; otherwise queue it (higher pri first) and return null. */
  get(lat0: number, lon0: number, lat1: number, lon1: number, pri = 1): Path | null {
    if (Math.abs(lat0 - lat1) + Math.abs(lon0 - lon1) < 1e-5) return null;
    const k = key(lat0, lon0, lat1, lon1); const c = this.cache.get(k);
    if (c) return c === 'fail' ? null : c;
    if (!this.disabled && !this.pending.has(k)) {
      this.pending.add(k); this.queue.push({ k, a: [lon0, lat0], b: [lon1, lat1], pri });
      if (this.queue.length > 400) { const drop = this.queue.sort((x, y) => y.pri - x.pri).splice(300); drop.forEach(d => this.pending.delete(d.k)); }
      this.pump();
    } else if (this.pending.has(k)) { const q = this.queue.find(x => x.k === k); if (q && pri > q.pri) q.pri = pri; }
    return null;
  }
  private async pump() {
    if (this.busy || !this.queue.length || this.disabled) return;
    this.busy = true;
    const wait = Math.max(0, this.last + 1050 - Date.now()); if (wait) await new Promise(r => setTimeout(r, wait));
    this.queue.sort((x, y) => y.pri - x.pri); const batch = this.queue.splice(0, 25);
    // chain the legs a1->b1->a2->b2...; the connector legs b_i->a_{i+1} are ignored
    const pts: [number, number][] = []; batch.forEach(q => { pts.push(q.a, q.b); });
    const url = `${ROUTER}/route/v1/driving/${pts.map(p => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(';')}?overview=false&steps=true&geometries=geojson`;
    this.last = Date.now();
    try {
      const r = await fetch(url); if (r.status === 429) throw new Error('rate limited');
      const j = await r.json(); if (j.code !== 'Ok') throw new Error(j.code);
      const legs = j.routes[0].legs as { steps: { geometry: { coordinates: [number, number][] } }[] }[];
      batch.forEach((q, i) => {
        const leg = legs[2 * i]; const c: [number, number][] = [];
        for (const s of leg?.steps ?? []) for (const p of s.geometry.coordinates) { const l = c[c.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) c.push(p); }
        if (c.length < 2) { this.cache.set(q.k, 'fail'); return; }
        c[0] = q.a; c[c.length - 1] = q.b;   // start and end exactly at the stops
        const cum = [0]; const kx = Math.cos((q.a[1] * Math.PI) / 180);
        for (let n = 1; n < c.length; n++) cum.push(cum[n - 1] + Math.hypot((c[n][0] - c[n - 1][0]) * kx, c[n][1] - c[n - 1][1]));
        this.cache.set(q.k, { c, cum });
      });
      this.listeners.forEach(f => f());
    } catch {
      batch.forEach(q => { if (!this.cache.has(q.k)) this.queue.push({ ...q, pri: q.pri - 1 }); });
      this.last = Date.now() + 4000;   // back off after an error
      if (++this.errors > 8) this.disabled = true;   // routing unavailable: keep straight lines
    } finally {
      batch.forEach(q => { if (this.cache.has(q.k)) this.pending.delete(q.k); });
      this.busy = false; if (this.queue.length) this.pump();
    }
  }
  private errors = 0;
  get unavailable() { return this.disabled; }
}
export const roads = new RoadRouter();

/** Point and heading at fraction f (0..1) along a path. */
export function along(p: Path, f: number): { lon: number; lat: number; bearing: number } {
  const L = p.cum[p.cum.length - 1]; const d = Math.max(0, Math.min(1, f)) * L;
  let lo = 0, hi = p.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.cum[m] <= d) lo = m; else hi = m; }
  const a = p.c[lo], b = p.c[hi]; const seg = p.cum[hi] - p.cum[lo]; const g = seg > 0 ? (d - p.cum[lo]) / seg : 0;
  const kx = Math.cos((a[1] * Math.PI) / 180);
  return { lon: a[0] + (b[0] - a[0]) * g, lat: a[1] + (b[1] - a[1]) * g, bearing: (Math.atan2((b[0] - a[0]) * kx, b[1] - a[1]) * 180) / Math.PI };
}
