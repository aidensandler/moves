/** Trip origins per 5-minute block, split by trip type, for the dock chart (like the MOVES "Daily personTrips in ODD" chart). */
import type { Scenario } from './types';

export interface TypeBins { labels: string[]; colors: string[]; bins: number[][]; max: number }
// 2020 MOVES names abbreviate schools: 'Lower Merion Hs', 'Bala-Cynwyd Ms', 'Penn Wynne Sch', 'Merion El Sch', 'Harriton Shs'
const SCHOOL = /\b(school|sch|elementary|elem|el|middle|ms|hs|shs|jhs|es|ps|academy|universit\w*|college|montessori|prep)\b/i;

export function tripTypes(sc: Scenario): { labels: string[]; colors: string[]; cat: (r: number) => number } {
  const T = sc.trips; const src = sc.meta.source ?? 'synthetic';
  let labels: string[], colors: string[], cat: (r: number) => number;
  if (src === 'synthetic') {
    labels = ['School trips', 'Work trips', 'Other trips']; colors = ['#3C78C3', '#F28C38', '#4E9F3D'];
    cat = r => { const w = T.o[r] === 'W' || T.d[r] === 'W'; return w && T.tier[r] === 1 ? 0 : w && T.tier[r] >= 3 && T.tier[r] !== 9 ? 1 : 2; };
  } else if (src === 'report') {
    // the 2020 MOVES trip ends carry place names only, so school trips are recognised by name
    labels = ['School trips', 'Trips home', 'Other trips']; colors = ['#3C78C3', '#9A6BD1', '#4E9F3D'];
    cat = r => (SCHOOL.test(T.o[r]) || SCHOOL.test(T.d[r]) ? 0 : /^home$/i.test(T.d[r]) ? 1 : 2);
  } else { labels = ['Requested trips']; colors = ['#4E9F3D']; cat = () => 0; }
  return { labels, colors, cat };
}
export function tripTypeBins(sc: Scenario): TypeBins {
  const T = sc.trips; const { labels, colors, cat } = tripTypes(sc);
  const bins = Array.from({ length: 288 }, () => new Array(labels.length).fill(0));
  for (let r = 0; r < T.req.length; r++) {
    const t = T.req[r]; if (t < 0) continue;
    bins[Math.min(287, Math.floor((t % 86400) / 300))][cat(r)]++;
  }
  const max = Math.max(1, ...bins.map(b => b.reduce((a, x) => a + x, 0)));
  return { labels, colors, bins, max };
}
