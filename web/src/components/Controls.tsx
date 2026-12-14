import type { Filters } from '../types';
export default function Controls({ filters: f, setFilters, demographics, source }: { filters: Filters; setFilters: (f: Filters) => void; demographics: boolean; source?: string }) {
  const set = (p: Partial<Filters>) => setFilters({ ...f, ...p });
  return (
    <details className="panel">
      <summary>Show cars carrying</summary>
      {!demographics && <p className="muted">{source === 'handyrides' ? 'HandyRides plans have' : 'The 2020 MOVES data has'} no ages or genders, so these scenarios filter by riders on board only.</p>}
      <label className="row">Riders' age
        <select disabled={!demographics} value={f.age} onChange={e => set({ age: e.target.value as Filters['age'] })}>
          <option value="all">Any age</option><option value="child">Children (under 18)</option><option value="adult">Adults (18–64)</option><option value="senior">Seniors (65+)</option>
        </select></label>
      <label className="row">Riders' gender
        <select disabled={!demographics} value={f.gender} onChange={e => set({ gender: e.target.value as Filters['gender'] })}>
          <option value="any">Any</option><option value="female">Female</option><option value="male">Male</option>
        </select></label>
      <label className="check"><input type="checkbox" disabled={!demographics} checked={f.childrenOnly} onChange={e => set({ childrenOnly: e.target.checked })} />Children-only rides</label>
      <div className="row">Riders on board
        <span className="range">
          <input aria-label="Minimum riders" type="number" min={0} max={7} value={f.occMin} onChange={e => set({ occMin: Math.min(+e.target.value, f.occMax) })} />
          to <input aria-label="Maximum riders" type="number" min={0} max={7} value={f.occMax} onChange={e => set({ occMax: Math.max(+e.target.value, f.occMin) })} />
        </span></div>
      <label className="check"><input type="checkbox" checked={f.showIdle} onChange={e => set({ showIdle: e.target.checked })} />Include empty cars</label>
    </details>
  );
}
