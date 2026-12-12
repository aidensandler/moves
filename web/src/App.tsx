import { useEffect, useMemo, useRef, useState } from 'react';
import type { DataIndex, Filters, IndexEntry, Scenario, Source } from './types';
import { DAYS, SOURCE_LABEL } from './types';
import { Fleet } from './fleet';
import MapView from './components/MapView';
import Controls from './components/Controls';
import Timeline from './components/Timeline';
import VehiclePanel from './components/VehiclePanel';
import CallRide, { type PickMode } from './components/CallRide';
import StatsPage from './components/StatsPage';

export interface RideLog { t: number; ok: boolean; text: string; vehicle?: number }

async function loadScenario(file: string): Promise<Scenario> {
  // scenario files are gzipped JSON (.jsonz), unzipped in the browser to keep the deployment small
  const r = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
  if (!r.ok || !r.body) throw new Error(`Could not load ${file}`);
  return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text());
}

export default function App() {
  const [index, setIndex] = useState<DataIndex | null>(null);
  const [source, setSource] = useState<Source>('report');
  const [city, setCity] = useState('montgomery');
  const [day, setDay] = useState('Mon');
  const [fleetSize, setFleetSize] = useState(200);
  const [year, setYear] = useState(2027);
  const [sc, setSc] = useState<Scenario | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState<'map' | 'stats'>('map');
  const [t, setT] = useState(7.5 * 3600);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(120);
  const [selected, setSelected] = useState<number | null>(null);
  const [filters, setFilters] = useState<Filters>({ gender: 'any', age: 'all', childrenOnly: false, occMin: 0, occMax: 7, showIdle: true });
  const [pick, setPick] = useState<PickMode>({ mode: 'none' });
  const [log, setLog] = useState<RideLog[]>([]);
  const [version, setVersion] = useState(0);
  const tRef = useRef(t);

  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/index.json`).then(r => r.json()).then(setIndex).catch(() => setError('Could not load data/index.json')); }, []);
  const options = useMemo(() => (index?.scenarios ?? []).filter(s => s.source === source && s.city === city), [index, source, city]);
  const entry: IndexEntry | undefined = useMemo(() => source === 'report'
    ? options.find(s => s.year === year) ?? options[0]
    : options.find(s => s.day === day && s.fleet === fleetSize) ?? options[0], [options, source, year, day, fleetSize]);

  useEffect(() => {
    if (!entry) return;
    setSc(null); setSelected(null); setError(''); setLog([]);
    loadScenario(entry.file).then(setSc).catch(e => setError(String(e.message || e)));
  }, [entry?.file]);
  const fleet = useMemo(() => (sc ? new Fleet(sc) : null), [sc]);
  const isReport = sc?.meta.source === 'report';
  useEffect(() => { if (isReport) setFilters(f => ({ ...f, gender: 'any', age: 'all', childrenOnly: false })); }, [isReport]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now(), raf = 0, lastUi = 0;
    const step = (now: number) => {
      tRef.current = Math.min(86399, tRef.current + ((now - last) / 1000) * speed); last = now;
      if (now - lastUi > 80) { setT(tRef.current); lastUi = now; }
      if (tRef.current >= 86399) setPlaying(false); else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed]);
  const seek = (x: number) => { tRef.current = x; setT(x); };
  const cityInfo = index?.cities[city];
  const fleets = [...new Set(options.map(o => o.fleet))].sort((a, b) => a - b);
  const years = [...new Set(options.map(o => o.year!).filter(Boolean))].sort();

  return (
    <div className="app">
      <header className="bar">
        <div className="brand"><span className="dot" aria-hidden />{city === 'mercer' ? 'MercerMOVES' : 'MontcoMOVES'}</div>
        <nav>
          <button className={page === 'map' ? 'on' : ''} onClick={() => setPage('map')}>Live fleet</button>
          <button className={page === 'stats' ? 'on' : ''} onClick={() => setPage('stats')}>Results</button>
        </nav>
        <div className="scenario">
          <label>Data <select value={source} onChange={e => setSource(e.target.value as Source)}>{(['report', 'synthetic'] as Source[]).map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select></label>
          <label>County <select value={city} onChange={e => setCity(e.target.value)}>{Object.entries(index?.cities ?? {}).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}</select></label>
          {source === 'report' ? (
            <label>Stage <select value={entry?.year ?? year} onChange={e => setYear(+e.target.value)}>{years.map(y => { const o = options.find(x => x.year === y)!; return <option key={y} value={y}>{y}: {o.stage}, {o.fleet.toLocaleString()} cars</option>; })}</select></label>
          ) : (<>
            <label>Day <select value={day} onChange={e => setDay(e.target.value)}>{DAYS.map(d => <option key={d}>{d}</option>)}</select></label>
            <label>Fleet <select value={fleetSize} onChange={e => setFleetSize(+e.target.value)}>{fleets.map(f => <option key={f} value={f}>{f.toLocaleString()} cars</option>)}</select></label>
          </>)}
        </div>
      </header>
      {error && <div className="error">{error}</div>}
      {page === 'map' ? (
        <main className="live">
          <aside className="rail">
            <Controls filters={filters} setFilters={setFilters} demographics={!isReport} />
            {sc && fleet && <CallRide sc={sc} fleet={fleet} t={t} pick={pick} setPick={setPick}
              onResult={(l) => { setLog(x => [l, ...x]); setVersion(v => v + 1); if (l.vehicle !== undefined) setSelected(l.vehicle); }} log={log} />}
          </aside>
          <section className="mapwrap">
            {sc && fleet && cityInfo ? <MapView sc={sc} fleet={fleet} t={t} filters={filters} selected={selected} onSelect={setSelected}
              pick={pick} setPick={setPick} version={version} center={cityInfo.center} zoom={cityInfo.zoom} /> : !error && <div className="loading">Loading…</div>}
            {sc && <Timeline t={t} seek={seek} playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} busy={sc.stats.vehicles_busy_5min} fleet={sc.meta.fleet} />}
            {sc && fleet && selected !== null && <VehiclePanel sc={sc} fleet={fleet} v={selected} t={t} onClose={() => setSelected(null)} />}
          </section>
        </main>
      ) : (
        sc && entry && index ? <StatsPage sc={sc} entry={entry} index={index} log={log} /> : <div className="loading">Loading results…</div>
      )}
    </div>
  );
}
