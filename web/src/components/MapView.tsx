import { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import type { Filters, Scenario } from '../types';
import { Fleet, matches, rideClass, isBusRide, heading } from '../fleet';
import { drawBus, drawCar, iconUrl, ICON_PR } from '../icons';
import { roads } from '../roads';
import type { PickMode } from './CallRide';
import type { Overlay } from '../overlay';

// Satellite: Esri World Imagery with Esri's road and place-name overlays; Streets: CARTO Voyager.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const SATELLITE: StyleSpecification = {
  version: 8,
  sources: {
    sat: { type: 'raster', tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' },
    roads: { type: 'raster', tiles: [`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom: 19, attribution: 'Roads © Esri' },
    places: { type: 'raster', tiles: [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom: 19 },
  },
  layers: [
    { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-brightness-max': 0.78, 'raster-saturation': -0.25, 'raster-contrast': 0.05 } },
    { id: 'roads', type: 'raster', source: 'roads', paint: { 'raster-opacity': 0.85 } },
    { id: 'places', type: 'raster', source: 'places', paint: { 'raster-opacity': 0.9 } },
  ],
};
const STREETS = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
// rider colours: yellow children (and full cars), teal seniors, blue adults, red your ride
const COLOR: Record<string, string> = { idle: '#B9C1C9', child: '#FFC20E', senior: '#00B39A', adult: '#2F7BF5', you: '#E2231A',
  occ1: '#9CCBFF', occ2: '#4C95FF', occ3: '#1D5FD6', occ4: '#FF7A1A' };   // full cars orange, so they never look like a school bus
const KEY_SYN = [['senior', 'Ride with a senior'], ['adult', 'Adult riders'], ['idle', 'Empty or waiting'], ['you', 'Your ride']];
const KEY_REP = [['occ1', '1 rider'], ['occ2', '2 riders'], ['occ3', '3 riders'], ['occ4', '4 or more riders'], ['idle', 'Empty or waiting'], ['you', 'Your ride']];

interface Props { sc: Scenario; fleet: Fleet; t: number; filters: Filters; selected: number | null; onSelect: (v: number | null) => void; pick: PickMode; setPick: (p: PickMode) => void;
  version: number; center: [number, number]; zoom: number; overlay: Overlay | null; follow: boolean; fitKey: string; area: [number, number][] }

function addIcons(m: maplibregl.Map) {
  const add = (id: string, cv: HTMLCanvasElement) => {
    if (m.hasImage(id)) return; const c = cv.getContext('2d')!;
    m.addImage(id, { width: cv.width, height: cv.height, data: new Uint8Array(c.getImageData(0, 0, cv.width, cv.height).data.buffer) }, { pixelRatio: ICON_PR });
  };
  for (const [k, col] of Object.entries(COLOR)) add(`veh-${k}`, drawCar(col));
  add('veh-bus', drawBus());
}
function addAppLayers(m: maplibregl.Map) {
  addIcons(m);
  const empty = { type: 'FeatureCollection' as const, features: [] };
  if (!m.getSource('area')) m.addSource('area', { type: 'geojson', data: empty });
  if (!m.getLayer('area-fill')) m.addLayer({ id: 'area-fill', type: 'fill', source: 'area', paint: { 'fill-color': '#E77500', 'fill-opacity': 0.05 } });
  if (!m.getLayer('area-line')) m.addLayer({ id: 'area-line', type: 'line', source: 'area', paint: { 'line-color': '#E77500', 'line-width': 2.5, 'line-dasharray': [3, 2] } });
  if (!m.getSource('routes')) m.addSource('routes', { type: 'geojson', data: empty });
  if (!m.getSource('cars')) m.addSource('cars', { type: 'geojson', data: empty });
  if (!m.getLayer('route-casing')) m.addLayer({ id: 'route-casing', type: 'line', source: 'routes', filter: ['!=', ['get', 'kind'], 'old'], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#000', 'line-width': 9 } });
  if (!m.getLayer('route-old')) m.addLayer({ id: 'route-old', type: 'line', source: 'routes', filter: ['==', ['get', 'kind'], 'old'], layout: { 'line-cap': 'round' },
    paint: { 'line-color': '#FFFFFF', 'line-width': 3, 'line-dasharray': [1.4, 1.4] } });
  if (!m.getLayer('route')) m.addLayer({ id: 'route', type: 'line', source: 'routes', filter: ['!=', ['get', 'kind'], 'old'], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['match', ['get', 'kind'], 'new', '#E2231A', '#FFC20E'], 'line-width': 5 } });
  // a white halo marks the selected vehicle; vehicles are drawn as cars, or school buses for children-only rides
  if (!m.getLayer('car-sel')) m.addLayer({ id: 'car-sel', type: 'circle', source: 'cars', filter: ['==', ['get', 'sel'], true],
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 10, 15, 26], 'circle-color': 'rgba(255,255,255,.25)', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 } });
  if (!m.getLayer('cars')) m.addLayer({ id: 'cars', type: 'symbol', source: 'cars',
    layout: { 'icon-image': ['get', 'icon'], 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'occ'],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 9, ['+', 0.32, ['*', 0.03, ['get', 'occ']]], 12, ['+', 0.55, ['*', 0.05, ['get', 'occ']]], 15, ['+', 0.95, ['*', 0.06, ['get', 'occ']]], 17, ['+', 1.4, ['*', 0.06, ['get', 'occ']]]] } });
}

const busIcon = typeof document !== 'undefined' ? iconUrl(drawBus()) : '';
const carIcons: Record<string, string> = typeof document !== 'undefined' ? Object.fromEntries(Object.entries(COLOR).map(([k, c]) => [k, iconUrl(drawCar(c))])) : {};
export default function MapView({ sc, fleet, t, filters, selected, onSelect, pick, setPick, version, center, zoom, overlay, follow, fitKey, area }: Props) {
  const el = useRef<HTMLDivElement>(null); const map = useRef<maplibregl.Map | null>(null);
  const [styleTick, setStyleTick] = useState(0); const [base, setBase] = useState<'satellite' | 'streets'>('satellite');
  const markers = useRef<maplibregl.Marker[]>([]); const pins = useRef<maplibregl.Marker[]>([]); const depotMarks = useRef<maplibregl.Marker[]>([]);
  const pickRef = useRef(pick); pickRef.current = pick;
  const ok = () => !!map.current && !!map.current.getSource('cars');
  const lastBearing = useRef<Map<number, number>>(new Map());   // parked vehicles keep pointing the way they last drove
  const [roadTick, setRoadTick] = useState(0);
  useEffect(() => { fleet.useRoads = true; const off = roads.onUpdate(() => setRoadTick(x => x + 1)); return () => { off(); }; }, [fleet]);
  // when zoomed in, ask for road paths for the moving cars in view (nearest the centre first, at most 40)
  const reqTick = Math.floor(t / 45);
  useEffect(() => {
    const m = map.current; if (!m || m.getZoom() < 10.5) return;
    const b = m.getBounds(); const c = m.getCenter();
    const vis = fleet.at(t).filter(s => s.leg && b.contains([s.lon, s.lat]))
      .sort((a, z) => Math.hypot(a.lon - c.lng, a.lat - c.lat) - Math.hypot(z.lon - c.lng, z.lat - c.lat)).slice(0, 120);
    for (const s of vis) {
      const l = s.leg!; roads.get(l[3], l[4], l[5], l[6], s.v === selected ? 6 : 3);
      const nx = fleet.upcoming(s.v, l[2], 2).find(x => x[1] >= l[2]); if (nx) roads.get(nx[3], nx[4], nx[5], nx[6], 1);
    }
  }, [reqTick, fleet, selected]);
  useEffect(() => {
    const m = new maplibregl.Map({ container: el.current!, style: SATELLITE, center, zoom, attributionControl: { compact: true } });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    // app layers are re-added whenever a basemap style finishes loading
    const attach = () => { try { if (m.isStyleLoaded() && !m.getSource('cars')) { addAppLayers(m); setStyleTick(x => x + 1); } } catch { /* style still loading */ } };
    m.on('style.load', () => { addAppLayers(m); setStyleTick(x => x + 1); });
    m.on('load', attach); m.on('styledata', attach);
    if (m.isStyleLoaded()) attach();   // an inline style can finish loading before these handlers exist (Safari)
    m.on('click', 'cars', e => { if (pickRef.current.mode !== 'none') return; const f = e.features?.[0]; if (f) onSelect(f.properties!.v as number); });
    m.on('mouseenter', 'cars', () => (m.getCanvas().style.cursor = 'pointer')); m.on('mouseleave', 'cars', () => (m.getCanvas().style.cursor = ''));
    m.on('click', e => {
      const p = pickRef.current;
      if (p.mode === 'origin') setPick({ ...p, mode: 'dest', origin: [e.lngLat.lat, e.lngLat.lng] });
      else if (p.mode === 'dest') setPick({ ...p, mode: 'ready', dest: [e.lngLat.lat, e.lngLat.lng] });
    });
    map.current = m; (window as unknown as { __mmap: maplibregl.Map }).__mmap = m;   // handy for scripted checks
    return () => { m.remove(); map.current = null; };
  }, []);
  const firstBase = useRef(true);
  useEffect(() => { if (firstBase.current) { firstBase.current = false; return; } map.current?.setStyle(base === 'satellite' ? SATELLITE : STREETS, { diff: false }); }, [base]);   // a full reload, so 'style.load' fires and the app's layers are re-added
  useEffect(() => { map.current?.flyTo({ center, zoom, duration: 800 }); }, [center[0], center[1], zoom]);
  // cars
  useEffect(() => {
    if (!ok()) return;
    const lb = lastBearing.current;
    const feats = fleet.at(t).filter(s => !isNaN(s.lat) && matches(s, filters, sc)).map(s => {
      const h = heading(s); if (h !== null) lb.set(s.v, h);
      const bus = isBusRide(s, sc);
      return { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [s.lon, s.lat] },
        properties: { v: s.v, occ: s.riders.length, icon: bus ? 'veh-bus' : `veh-${rideClass(s, sc)}`, bearing: lb.get(s.v) ?? 0, sel: s.v === selected } };
    });
    (map.current!.getSource('cars') as GeoJSONSource).setData({ type: 'FeatureCollection', features: feats });
  }, [t, filters, selected, fleet, sc, version, styleTick, roadTick]);
  // service area outline (convex hull of all trip ends)
  useEffect(() => {
    if (!ok()) return; const src = map.current!.getSource('area') as GeoJSONSource | undefined;
    src?.setData(area.length > 3 ? { type: 'Feature', geometry: { type: 'Polygon', coordinates: [area] }, properties: {} } : { type: 'FeatureCollection', features: [] });
  }, [area, styleTick]);
  // route lines and numbered stop discs
  useEffect(() => {
    if (!ok()) return; const m = map.current!;
    const f = (overlay?.lines ?? []).filter(l => l.coords.length > 1).map(l => ({ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: l.coords }, properties: { kind: l.kind } }));
    (m.getSource('routes') as GeoJSONSource).setData({ type: 'FeatureCollection', features: f });
    markers.current.forEach(x => x.remove()); markers.current = [];
    for (const st of overlay?.stops ?? []) {
      const d = document.createElement('div'); d.className = `stop stop-${st.kind}`; d.textContent = String(st.n); d.title = st.title;
      markers.current.push(new maplibregl.Marker({ element: d }).setLngLat([st.lon, st.lat]).addTo(m));
    }
  }, [overlay, styleTick]);
  // fleet depots
  useEffect(() => {
    const m = map.current; if (!m) return;
    depotMarks.current.forEach(x => x.remove()); depotMarks.current = [];
    for (const d of fleet.depots) {
      const el = document.createElement('div'); el.className = 'depot'; el.textContent = 'Depot'; el.title = `Fleet depot: ${d.cars.toLocaleString()} cars start and end the day here`;
      depotMarks.current.push(new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat([d.lon, d.lat]).addTo(m));
    }
  }, [fleet]);
  // pickup and drop-off pins while a ride is being set up
  useEffect(() => {
    const m = map.current; if (!m) return;
    pins.current.forEach(x => x.remove()); pins.current = [];
    const add = (ll: [number, number] | undefined, cls: string, txt: string) => {
      if (!ll) return; const d = document.createElement('div'); d.className = `pin ${cls}`; d.textContent = txt;
      pins.current.push(new maplibregl.Marker({ element: d, anchor: 'bottom' }).setLngLat([ll[1], ll[0]]).addTo(m));
    };
    if (!overlay?.stops.some(st => st.kind === 'you')) { add(pick.origin, 'pin-o', 'Pickup'); add(pick.dest, 'pin-d', 'Drop-off'); }
    m.getCanvas().style.cursor = pick.mode === 'origin' || pick.mode === 'dest' ? 'crosshair' : '';
    m.getContainer().classList.toggle('picking', pick.mode === 'origin' || pick.mode === 'dest');   // let clicks pass through stop discs
  }, [pick, overlay]);
  // zoom to a newly selected car's route or a new ride offer, leaving room for the side panel;
  // when an offer is cancelled, go back to the view from before it
  const saved = useRef<{ center: maplibregl.LngLat; zoom: number } | null>(null); const lastKey = useRef('');
  useEffect(() => {
    const m = map.current; if (!m) return;
    const prev = lastKey.current; lastKey.current = fitKey;
    if (!fitKey && prev.startsWith('offer-') && saved.current) { m.flyTo({ ...saved.current, duration: 700 }); saved.current = null; return; }
    if (fitKey.startsWith('offer-') && !saved.current) saved.current = { center: m.getCenter(), zoom: m.getZoom() };
    if (fitKey.startsWith('car-')) saved.current = null;
    if (!fitKey || !overlay) return;
    const pts = [...overlay.lines.flatMap(l => l.coords), ...overlay.stops.map(s => [s.lon, s.lat] as [number, number])].filter(p => !isNaN(p[0]));
    if (!pts.length) return;
    const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    m.fitBounds(b, { padding: { top: 90, bottom: 140, left: 360, right: 510 }, maxZoom: 15, duration: 900 });
  }, [fitKey]);
  // keep the selected car in view
  useEffect(() => {
    const m = map.current; if (!m || !follow || selected === null) return;
    const s = fleet.at(t)[selected]; if (!isNaN(s.lat)) m.easeTo({ center: [s.lon, s.lat], duration: 300 });
  }, [t, follow, selected]);
  return (
    <>
      <div ref={el} className="map" />
      <div className="basemap" role="group" aria-label="Basemap">
        <button className={base === 'satellite' ? 'on' : ''} onClick={() => setBase('satellite')}>Satellite</button>
        <button className={base === 'streets' ? 'on' : ''} onClick={() => setBase('streets')}>Streets</button>
      </div>
      <div className="legend" aria-label="Map key">
        {sc.meta.source !== 'handyrides' && <span><img src={busIcon} alt="" />School run (children on board)</span>}
        {(sc.meta.source === 'report' || sc.meta.source === 'handyrides' ? KEY_REP : KEY_SYN).map(([k, l]) =>
          <span key={k}><img src={carIcons[k]} alt="" />{l}</span>)}
        <span className="hint">Bigger vehicle, more riders. Click one to see who is on board.</span>
      </div>
    </>
  );
}
