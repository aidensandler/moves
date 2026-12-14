import { useState } from 'react';
import type { Scenario } from '../types';
import { Fleet, fmtTime } from '../fleet';
import { acceptOffer, findOffer, inArea, type Offer, type RideRequest } from '../plan';
import type { RideLog } from '../App';
export interface PickMode { mode: 'none' | 'origin' | 'dest' | 'ready'; origin?: [number, number]; dest?: [number, number] }
interface P { sc: Scenario; fleet: Fleet; t: number; pick: PickMode; setPick: (p: PickMode) => void; onResult: (l: RideLog) => void; log: RideLog[];
  onPreview: (o: Offer | null) => void; onCancel: () => void; area: [number, number][] }
const toSec = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };
const minOf = (s: number) => Math.floor(s / 60);   // whole clock minutes, as displayed
export default function CallRide({ sc, fleet, t, pick, setPick, onResult, log, onPreview, onCancel, area }: P) {
  const demo = (sc.meta.source ?? 'synthetic') === 'synthetic'; const cap = sc.meta.params.capacity;
  const [who, setWho] = useState<'child' | 'adult' | 'senior'>('adult'); const [party, setParty] = useState(1); const [female, setFemale] = useState(true);
  const [when, setWhen] = useState<'now' | 'later'>('now'); const [later, setLater] = useState('12:00'); const [detour, setDetour] = useState(30);
  const [offer, setOffer] = useState<{ o: Offer; req: RideRequest } | null>(null); const [msg, setMsg] = useState('');
  const age = demo ? (who === 'child' ? 12 : who === 'senior' ? 72 : 35) : -1;   // the 2020 data has no ages
  const step = pick.mode === 'none' ? 'Choose where to be picked up and dropped off.' : pick.mode === 'origin' ? 'Click the map at your pickup point.' : pick.mode === 'dest' ? 'Now click your drop-off point.' : 'Ready.';
  const fail = (text: string) => { setMsg(text); onResult({ t, ok: false, text }); };
  const find = () => {
    if (!pick.origin || !pick.dest) return;
    if (!Number.isInteger(party) || party < 1 || party > cap) { setMsg(`Party size must be a whole number from 1 to ${cap}.`); return; }
    if (when === 'later' && toSec(later) < minOf(t) * 60) { setMsg(`${fmtTime(toSec(later))} has already passed. Choose a time after ${fmtTime(t)}`); return; }
    if (!inArea(area, pick.origin[0], pick.origin[1])) return fail('Your pickup is outside the service area (the dashed outline on the map).');
    if (!inArea(area, pick.dest[0], pick.dest[1])) return fail('Your drop-off is outside the service area (the dashed outline on the map).');
    const reqT = when === 'now' ? t : toSec(later);
    const req: RideRequest = { olat: pick.origin[0], olon: pick.origin[1], dlat: pick.dest[0], dlon: pick.dest[1], party, age, female, t: reqT, maxDetour: detour / 100 };
    const r = findOffer(fleet, sc, req, t);
    if ('v' in r) { setOffer({ o: r as Offer, req }); onPreview(r as Offer); setMsg(''); } else fail(r.reason);
  };
  const confirm = () => {
    if (!offer) return; const { o, req } = offer; acceptOffer(fleet, sc, o, req);
    onResult({ t, ok: true, vehicle: o.v, pickT: o.pickT, dropT: o.dropT,
      text: `Car ${o.v + 1}: pickup ${fmtTime(o.pickT)}, drop-off ${fmtTime(o.dropT)}${o.shared ? `, sharing with ${o.shared} other rider${o.shared > 1 ? 's' : ''}` : ''}.` });
    setOffer(null); onPreview(null); setPick({ mode: 'none' });
  };
  const cancel = () => { setOffer(null); onPreview(null); setPick({ mode: 'none' }); setMsg(''); onCancel(); };
  const wait = offer ? Math.max(0, minOf(offer.o.pickT) - minOf(offer.req.t)) : 0;
  const late = offer ? Math.ceil(Math.max(0, ...offer.o.delayed.map(d => d.mins))) : 0;
  const booked = log.filter(l => l.ok); const failed = log.filter(l => !l.ok).slice(0, 2);
  const status = (l: RideLog) => (l.dropT !== undefined && t >= l.dropT ? 'Completed' : l.pickT !== undefined && t >= l.pickT ? 'On board' : 'Booked');
  return (
    <details className="panel" open>
      <summary>Call or schedule a ride</summary>
      {demo && <label className="row">Rider<select value={who} onChange={e => setWho(e.target.value as typeof who)}><option value="adult">Adult</option><option value="child">Child (rides with children only)</option><option value="senior">Senior</option></select></label>}
      {demo && <label className="row">Gender<select value={female ? 'f' : 'm'} onChange={e => setFemale(e.target.value === 'f')}><option value="f">Female</option><option value="m">Male</option></select></label>}
      <label className="row">Party size<input type="number" min={1} max={cap} step={1} value={party} onChange={e => setParty(Math.round(+e.target.value))} /></label>
      <label className="row">When<select value={when} onChange={e => setWhen(e.target.value as 'now' | 'later')}><option value="now">Now ({fmtTime(t)})</option><option value="later">Later today</option></select></label>
      {when === 'later' && <label className="row">Pickup time<input type="time" value={later} onChange={e => setLater(e.target.value)} /></label>}
      <label className="row">Detour I'll accept<span className="range"><input type="range" min={0} max={60} step={5} value={detour} onChange={e => setDetour(+e.target.value)} />{detour}%</span></label>
      <p className="step">{step}</p>
      {!offer && <div className="buttons">
        {pick.mode !== 'ready' ? <button onClick={() => { setMsg(''); setPick({ mode: 'origin' }); }}>Set pickup and drop-off</button> : <button className="primary" onClick={find}>Find a car</button>}
        {pick.mode !== 'none' && <button className="ghost" onClick={cancel}>Cancel</button>}
      </div>}
      {msg && <p className="err" role="alert">{msg}</p>}
      {offer && (
        <div className="offer" role="status">
          <h3>Car {offer.o.v + 1} can take you</h3>
          <dl>
            <dt>Pickup</dt><dd>{fmtTime(offer.o.pickT)} ({wait} min wait)</dd>
            <dt>Drop-off</dt><dd>{fmtTime(offer.o.dropT)}</dd>
            <dt>Your detour</dt><dd>+{Math.round(offer.o.detour * 100)}% vs. driving straight there</dd>
            <dt>Sharing with</dt><dd>{offer.o.shared ? `${offer.o.shared} rider${offer.o.shared > 1 ? 's' : ''}` : 'nobody (a car to yourself)'}</dd>
            <dt>Effect on others</dt><dd>{offer.o.delayed.length ? `${offer.o.delayed.length} rider${offer.o.delayed.length > 1 ? 's' : ''} picked up or dropped off up to ${late} min later` : 'no other rider is delayed'}</dd>
          </dl>
          <p className="muted">On the map: dashed white is the car's current route, red is the new route with you in it.</p>
          <div className="buttons"><button className="primary" onClick={confirm}>Confirm ride</button><button className="ghost" onClick={cancel}>Cancel</button></div>
        </div>)}
      {booked.length > 0 && <><h3 className="loghead">Your rides</h3><ul className="log">{booked.map((l, i) => <li key={i} className="ok"><b>{status(l)}</b> {l.text}</li>)}</ul></>}
      {failed.length > 0 && <ul className="log">{failed.map((l, i) => <li key={i} className="no">{fmtTime(l.t)}: {l.text}</li>)}</ul>}
    </details>
  );
}
