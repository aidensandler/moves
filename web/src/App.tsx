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
import OpenPlan from './components/OpenPlan';
import Logo from './components/Logo';
import Departures from './components/Departures';
import { scenarioFromHandyRides } from './handyrides';
import type { Offer } from './plan';
import { carOverlay, offerOverlay } from './overlay';
import { tripTypeBins } from './tripTypes';
import { roads } from './roads';

export interface RideLog { t: number; ok: boolean; text: string; vehicle?: number }

// data files are gzipped (.jsonz scenarios, .csvz HandyRides exports) and unzipped in the browser
async function gunzipText(file: string): Promise<string> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
  if (!r.ok || !r.body) throw new Error(`Could not load ${file}`);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
}
async function loadScenario(e: IndexEntry): Promise<Scenario> {
  if (e.source === 'handyrides')
    return scenarioFromHandyRides(await gunzipText(e.file), e.bob ? await gunzipText(e.bob) : null,
      { name: e.label ?? e.id, capacity: e.seats ?? 4, mph: e.mph ?? 20, plannedFleet: e.planned_fleet, city: e.city });
  return JSON.parse(await gunzipText(e.file));
}

export default function App() {
  const [index, setIndex] = useState<DataIndex | null>(null);
  const [source, setSource] = useState<Source>('report');
  const [city, setCity] = useState('montgomery');
  const [day, setDay] = useState('Mon');
  const [fleetSize, setFleetSize] = useState(200);
  const [year, setYear] = useState(2027);
  const [planId, setPlanId] = useState('');
  const [custom, setCustom] = useState<{ sc: Scenario; name: string } | null>(null);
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
  const [preview, setPreview] = useState<Offer | null>(null);
  const [follow, setFollow] = useState(false);
  const [roadTick, setRoadTick] = useState(0);
  useEffect(() => roads.onUpdate(() => setRoadTick(x => x + 1)) as unknown as () => void, []);
  const tRef = useRef(t);

  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/index.json`).then(r => r.json()).then(setIndex).catch(() => setError('Could not load data/index.json')); }, []);
  const options = useMemo(() => (index?.scenarios ?? []).filter(s => s.source === source && s.city === city), [index, source, city]);
  const indexEntry: IndexEntry | undefined = useMemo(() => source === 'report'
    ? options.find(s => s.year === year) ?? options[0]
    : source === 'handyrides' ? options.find(s => s.id === planId) ?? options[0]
    : options.find(s => s.day === day && s.fleet === fleetSize) ?? options[0], [options, source, year, day, fleetSize, planId]);
  const entry: IndexEntry | undefined = custom
    ? { id: 'custom', source: 'handyrides', city: 'custom', fleet: custom.sc.meta.fleet, file: '', label: custom.name, ...entryStats(custom.sc) }
    : indexEntry;

  useEffect(() => {
    if (custom) { setSc(custom.sc); setSelected(null); setError(''); setLog([]); return; }
    if (!indexEntry) return;
    setSc(null); setSelected(null); setError(''); setLog([]);
    loadScenario(indexEntry).then(setSc).catch(e => setError(String(e.message || e)));
  }, [indexEntry?.id, custom]);
  const fleet = useMemo(() => (sc ? new Fleet(sc) : null), [sc]);
  const isReport = sc?.meta.source === 'report' || sc?.meta.source === 'handyrides';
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
  const tick = Math.floor(t / 20);
  const types = useMemo(() => (sc ? tripTypeBins(sc) : null), [sc, version]);
  const overlay = useMemo(() => {
    if (!sc || !fleet) return null;
    if (preview) { const s0 = fleet.at(preview.now)[preview.v]; return offerOverlay(sc, preview, s0.lat, s0.lon); }
    return selected !== null ? carOverlay(sc, fleet, selected, t) : null;
  }, [sc, fleet, preview, selected, tick, version, roadTick]);
  // brand follows the county being shown: MercerMOVES, MontgomeryMOVES, AtlantaMOVES
  const brandCity = custom ? 'HandyRides' : city === 'mercer' ? 'Mercer' : city === 'atlanta' ? 'Atlanta' : 'Montgomery';
  useEffect(() => { document.title = `${brandCity}MOVES: shared rides`; }, [brandCity]);
  const cityInfo = custom ? { name: 'Your HandyRides plan', center: custom.sc.meta.center!, zoom: 11 } : index?.cities[city];
  const cityKeys = Object.keys(index?.cities ?? {}).filter(k => (index?.scenarios ?? []).some(s => s.source === source && s.city === k));
  useEffect(() => { if (cityKeys.length && !cityKeys.includes(city)) setCity(cityKeys[0]); }, [source, index]);
  const fleets = [...new Set(options.map(o => o.fleet))].sort((a, b) => a - b);
  const years = [...new Set(options.map(o => o.year!).filter(Boolean))].sort();

  return (
    <div className="app">
      <header className="bar">
        <div className="brand"><Logo label={`${brandCity}MOVES logo`} />{brandCity}MOVES</div>
        {!custom && <div className="county" role="group" aria-label="County">
          {cityKeys.map(k => <button key={k} className={city === k ? 'on' : ''} onClick={() => setCity(k)}>{k === 'mercer' ? 'Mercer' : k === 'montgomery' ? 'Montgomery' : 'Atlanta'}</button>)}
        </div>}
        <nav>
          <button className={page === 'map' ? 'on' : ''} onClick={() => setPage('map')}>Live fleet</button>
          <button className={page === 'stats' ? 'on' : ''} onClick={() => setPage('stats')}>Results</button>
        </nav>
        <div className="scenario">
          {custom ? <><span className="pill">{custom.name}: {custom.sc.meta.fleet.toLocaleString()} cars</span><button className="linkbtn" onClick={() => setCustom(null)}>Close plan</button></> : <>
          <label>Data <select value={source} onChange={e => setSource(e.target.value as Source)}>{(['report', 'handyrides', 'synthetic'] as Source[]).map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</select></label>
          {source === 'handyrides' ? (
            <label>Plan <select value={indexEntry?.id ?? ''} onChange={e => setPlanId(e.target.value)}>{options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
          ) : source === 'report' ? (
            <label>Stage <select value={entry?.year ?? year} onChange={e => setYear(+e.target.value)}>{years.map(y => { const o = options.find(x => x.year === y)!; return <option key={y} value={y}>{y}: {o.stage}, {o.fleet.toLocaleString()} cars</option>; })}</select></label>
          ) : (<>
            <label>Day <select value={day} onChange={e => setDay(e.target.value)}>{DAYS.map(d => <option key={d}>{d}</option>)}</select></label>
            <label>Fleet <select value={fleetSize} onChange={e => setFleetSize(+e.target.value)}>{fleets.map(f => <option key={f} value={f}>{f.toLocaleString()} cars</option>)}</select></label>
          </>)}</>}
        </div>
      </header>
      {error && <div className="error">{error}</div>}
      {page === 'map' ? (
        <main className="live">
          <aside className="rail">
            {sc && fleet && <Departures sc={sc} fleet={fleet} t={t} version={version} onSelect={v => { setSelected(v); setPlaying(false); }} />}
            {sc && fleet && <CallRide sc={sc} fleet={fleet} t={t} pick={pick} setPick={setPick} onPreview={o => { setPreview(o); if (o) { setPlaying(false); setSelected(o.v); } }}
              onResult={(l) => { setLog(x => [l, ...x]); setVersion(v => v + 1); if (l.vehicle !== undefined) { setSelected(l.vehicle); setFollow(true); } }} log={log} />}
            <Controls filters={filters} setFilters={setFilters} demographics={!isReport} />
            <OpenPlan onLoad={(s, name) => { setCustom({ sc: s, name }); setPage('map'); }} />
          </aside>
          <section className="mapwrap">
            {sc && fleet && cityInfo ? <MapView sc={sc} fleet={fleet} t={t} filters={filters} selected={selected} onSelect={setSelected}
              pick={pick} setPick={setPick} version={version} center={cityInfo.center} zoom={cityInfo.zoom} overlay={overlay} follow={follow} fitKey={preview ? `offer-${preview.v}-${Math.round(preview.pickT)}` : selected !== null ? `car-${selected}-${version}` : ''} /> : !error && <div className="loading">Loading…</div>}
            {sc && types && <Timeline t={t} seek={seek} playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} busy={sc.stats.vehicles_busy_5min} fleet={sc.meta.fleet} types={types} />}
            {sc && fleet && selected !== null && <VehiclePanel sc={sc} fleet={fleet} v={selected} t={t} onClose={() => { setSelected(null); setFollow(false); }} follow={follow} setFollow={setFollow} />}
          </section>
        </main>
      ) : (
        sc && entry && index ? <StatsPage sc={sc} entry={entry} index={index} log={log} /> : <div className="loading">Loading results…</div>
      )}
    </div>
  );
}

function entryStats(sc: Scenario) {
  const s = sc.stats;
  return { trips: s.trips, served_share: s.served_share, trips_per_vehicle: s.trips_per_vehicle, avo: s.avo, avg_wait_min: s.avg_wait_min, deadhead_share: s.deadhead_share };
}
