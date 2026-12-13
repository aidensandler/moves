import { useState } from 'react';
import type { Scenario } from '../types';
import { Fleet, fmtTime } from '../fleet';
import { acceptOffer, findOffer, type Offer, type RideRequest } from '../plan';
import type { RideLog } from '../App';
export interface PickMode { mode: 'none' | 'origin' | 'dest' | 'ready'; origin?: [number, number]; dest?: [number, number] }
interface P { sc: Scenario; fleet: Fleet; t: number; pick: PickMode; setPick: (p: PickMode) => void; onResult: (l: RideLog) => void; log: RideLog[];
  onPreview: (o: Offer | null) => void }
const toSec = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 3600 + m * 60; };
export default function CallRide({ sc, fleet, t, pick, setPick, onResult, log, onPreview }: P) {
  const demo = (sc.meta.source ?? 'synthetic') === 'synthetic';
  const [who, setWho] = useState<'child' | 'adult' | 'senior'>('adult'); const [party, setParty] = useState(1); const [female, setFemale] = useState(true);
  const [when, setWhen] = useState<'now' | 'later'>('now'); const [later, setLater] = useState('12:00'); const [detour, setDetour] = useState(30);
  const [offer, setOffer] = useState<{ o: Offer; req: RideRequest } | null>(null); const [msg, setMsg] = useState('');
  const age = demo ? (who === 'child' ? 12 : who === 'senior' ? 72 : 35) : 35;
  const step = pick.mode === 'none' ? 'Choose where to be picked up and dropped off.' : pick.mode === 'origin' ? 'Click the map at your pickup point.' : pick.mode === 'dest' ? 'Now click your drop-off point.' : 'Ready.';
  const find = () => {
    if (!pick.origin || !pick.dest) return;
    const reqT = when === 'now' ? t : Math.max(t, toSec(later));
    const req: RideRequest = { olat: pick.origin[0], olon: pick.origin[1], dlat: pick.dest[0], dlon: pick.dest[1], party, age, female, t: reqT, maxDetour: detour / 100 };
    const r = findOffer(fleet, sc, req, t);
    if ('v' in r) { setOffer({ o: r as Offer, req }); onPreview(r as Offer); setMsg(''); } else { setMsg(r.reason); onResult({ t, ok: false, text: r.reason }); }
  };
  const confirm = () => {
    if (!offer) return; const { o, req } = offer; acceptOffer(fleet, sc, o, req);
    onResult({ t, ok: true, vehicle: o.v, text: `Car ${o.v + 1} picks you up at ${fmtTime(o.pickT)} and drops you off at ${fmtTime(o.dropT)}${o.shared ? `, sharing with ${o.shared} other rider${o.shared > 1 ? 's' : ''}` : ''}`.replace(/\.?$/, '.') });
    setOffer(null); onPreview(null); setPick({ mode: 'none' });
  };
  const cancel = () => { setOffer(null); onPreview(null); setPick({ mode: 'none' }); setMsg(''); };
  return (
    <details className="panel" open>
      <summary>Call or schedule a ride</summary>
      {demo && <label className="row">Rider<select value={who} onChange={e => setWho(e.target.value as typeof who)}><option value="adult">Adult</option><option value="child">Child (rides with children only)</option><option value="senior">Senior</option></select></label>}
      {demo && <label className="row">Gender<select value={female ? 'f' : 'm'} onChange={e => setFemale(e.target.value === 'f')}><option value="f">Female</option><option value="m">Male</option></select></label>}
      <label className="row">Party size<input type="number" min={1} max={sc.meta.params.capacity} value={party} onChange={e => setParty(+e.target.value)} /></label>
      <div className="row">When
        <span className="range"><select value={when} onChange={e => setWhen(e.target.value as 'now' | 'later')}><option value="now">Now ({fmtTime(t)})</option><option value="later">Later today</option></select>
          {when === 'later' && <input type="time" value={later} onChange={e => setLater(e.target.value)} />}</span></div>
      <label className="row">Detour I'll accept<span className="range"><input type="range" min={0} max={60} step={5} value={detour} onChange={e => setDetour(+e.target.value)} />{detour}%</span></label>
      <p className="step">{step}</p>
      {!offer && <div className="buttons">
        {pick.mode !== 'ready' ? <button onClick={() => setPick({ mode: 'origin' })}>Set pickup and drop-off</button> : <button className="primary" onClick={find}>Find a car</button>}
        {pick.mode !== 'none' && <button className="ghost" onClick={cancel}>Cancel</button>}
      </div>}
      {msg && <p className="err">{msg}</p>}
      {offer && (
        <div className="offer" role="status">
          <h3>Car {offer.o.v + 1} can take you</h3>
          <dl>
            <dt>Pickup</dt><dd>{fmtTime(offer.o.pickT)} ({Math.max(0, Math.round(offer.o.wait))} min wait)</dd>
            <dt>Drop-off</dt><dd>{fmtTime(offer.o.dropT)}</dd>
            <dt>Your detour</dt><dd>+{Math.round(offer.o.detour * 100)}% vs. driving straight there</dd>
            <dt>Sharing with</dt><dd>{offer.o.shared ? `${offer.o.shared} rider${offer.o.shared > 1 ? 's' : ''}` : 'nobody (a car to yourself)'}</dd>
            <dt>Effect on others</dt><dd>{offer.o.delayed.length ? `${offer.o.delayed.length} rider${offer.o.delayed.length > 1 ? 's arrive' : ' arrives'} up to ${Math.ceil(Math.max(...offer.o.delayed.map(d => d.mins)))} min later` : 'no other rider is delayed'}</dd>
          </dl>
          <p className="muted">On the map: dashed white is the car's current route, red is the new route with you in it.</p>
          <div className="buttons"><button className="primary" onClick={confirm}>Confirm ride</button><button className="ghost" onClick={cancel}>Cancel</button></div>
        </div>)}
      {log.length > 0 && <ul className="log">{log.slice(0, 4).map((l, i) => <li key={i} className={l.ok ? 'ok' : 'no'}>{fmtTime(l.t)}: {l.text}</li>)}</ul>}
    </details>
  );
}
