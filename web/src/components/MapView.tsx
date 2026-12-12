import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import type { Filters, Scenario } from '../types';
import { Fleet, matches, rideClass } from '../fleet';
import type { PickMode } from './CallRide';

const STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
const COLOR: Record<string, string> = { idle: '#8E99A8', child: '#F2B705', senior: '#1F8A8A', adult: '#3D4E9A', you: '#D6336C',
  occ1: '#9DB7D5', occ2: '#4A7FB8', occ3: '#1F4E8C', occ4: '#F2B705' };
const KEY_SYN = [['child', 'Children-only ride'], ['senior', 'Ride with a senior'], ['adult', 'Adult riders'], ['idle', 'Empty or waiting'], ['you', 'Your ride']];
const KEY_REP = [['occ1', '1 rider'], ['occ2', '2 riders'], ['occ3', '3 riders'], ['occ4', '4 or more riders'], ['idle', 'Empty or waiting'], ['you', 'Your ride']];

interface Props { sc: Scenario; fleet: Fleet; t: number; filters: Filters; selected: number | null; onSelect: (v: number | null) => void; pick: PickMode; setPick: (p: PickMode) => void; version: number; center: [number, number]; zoom: number }

export default function MapView({ sc, fleet, t, filters, selected, onSelect, pick, setPick, version, center, zoom }: Props) {
  const el = useRef<HTMLDivElement>(null); const map = useRef<maplibregl.Map | null>(null); const ready = useRef(false);
  const pickRef = useRef(pick); pickRef.current = pick;
  useEffect(() => {
    const m = new maplibregl.Map({ container: el.current!, style: STYLE, center, zoom, attributionControl: { compact: true } });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('load', () => {
      m.addSource('cars', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addSource('pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'cars', type: 'circle', source: 'cars', paint: {
        'circle-color': ['get', 'color'], 'circle-radius': ['interpolate', ['linear'], ['get', 'occ'], 0, 3.5, 1, 5, 7, 10],
        'circle-stroke-color': ['case', ['get', 'sel'], '#1C2430', '#ffffff'], 'circle-stroke-width': ['case', ['get', 'sel'], 3, 1] } });
      m.addLayer({ id: 'pins', type: 'circle', source: 'pins', paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'pin-labels', type: 'symbol', source: 'pins', layout: { 'text-field': ['get', 'label'], 'text-offset': [0, 1.4], 'text-size': 12, 'text-font': ['Open Sans Semibold'] }, paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
      m.on('click', 'cars', e => { if (pickRef.current.mode !== 'none') return; const f = e.features?.[0]; if (f) onSelect(f.properties!.v as number); });
      m.on('mouseenter', 'cars', () => (m.getCanvas().style.cursor = 'pointer')); m.on('mouseleave', 'cars', () => (m.getCanvas().style.cursor = ''));
      m.on('click', e => {
        const p = pickRef.current;
        if (p.mode === 'origin') setPick({ ...p, mode: 'dest', origin: [e.lngLat.lat, e.lngLat.lng] });
        else if (p.mode === 'dest') setPick({ ...p, mode: 'ready', dest: [e.lngLat.lat, e.lngLat.lng] });
      });
      ready.current = true;
    });
    map.current = m;
    return () => { m.remove(); map.current = null; ready.current = false; };
  }, []);
  useEffect(() => {
    const m = map.current; if (!m || !ready.current) return;
    const feats = fleet.at(t).filter(s => !isNaN(s.lat) && matches(s, filters, sc)).map(s => ({
      type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [s.lon, s.lat] },
      properties: { v: s.v, occ: s.riders.length, color: COLOR[rideClass(s, sc)], sel: s.v === selected } }));
    (m.getSource('cars') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: feats });
  }, [t, filters, selected, fleet, sc, version]);
  useEffect(() => { map.current?.flyTo({ center, zoom, duration: 800 }); }, [center[0], center[1], zoom]);
  useEffect(() => {
    const m = map.current; if (!m || !ready.current) return;
    const f: GeoJSON.Feature[] = [];
    if (pick.origin) f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [pick.origin[1], pick.origin[0]] }, properties: { color: '#D6336C', label: 'Pickup' } });
    if (pick.dest) f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [pick.dest[1], pick.dest[0]] }, properties: { color: '#1C2430', label: 'Drop-off' } });
    (m.getSource('pins') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: f });
    m.getCanvas().style.cursor = pick.mode === 'origin' || pick.mode === 'dest' ? 'crosshair' : '';
  }, [pick]);
  return (
    <>
      <div ref={el} className="map" />
      <div className="legend" aria-label="Map key">
        {(sc.meta.source === 'report' || sc.meta.source === 'handyrides' ? KEY_REP : KEY_SYN).map(([k, l]) =>
          <span key={k}><i style={{ background: COLOR[k] }} />{l}</span>)}
        <span className="hint">Larger dot = more riders. Click a car to see who is on board.</span>
      </div>
    </>
  );
}
