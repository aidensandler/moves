import Flap from './Flap';
import type { TypeBins } from '../tripTypes';
interface P { t: number; seek: (t: number) => void; playing: boolean; setPlaying: (b: boolean) => void; speed: number; setSpeed: (s: number) => void; busy: number[]; fleet: number; types: TypeBins }
const clock = (t: number) => { const h = Math.floor(t / 3600) % 24, m = Math.floor((t % 3600) / 60); return `${String(((h + 11) % 12) + 1).padStart(2, ' ')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const nice = (x: number) => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(v => v >= x) ?? x; };

/** The dock: flap clock, then trip origins per 5-minute block stacked by trip type, with the time scrubber on top. */
export default function Timeline({ t, seek, playing, setPlaying, speed, setSpeed, busy, fleet, types }: P) {
  const W = 1000, H = 62, top = nice(types.max), bw = W / 288;
  const busyNow = busy[Math.min(287, Math.floor(t / 300))] ?? 0;
  const bars: JSX.Element[] = [];
  types.bins.forEach((b, i) => {
    let y = H;
    b.forEach((n, k) => { if (!n) return; const h = (n / top) * H; y -= h; bars.push(<rect key={`${i}-${k}`} x={i * bw} y={y} width={bw * 0.86} height={h} fill={types.colors[k]} />); });
  });
  const nowBlock = Math.min(287, Math.floor(t / 300)); const nowCount = types.bins[nowBlock]?.reduce((a, x) => a + x, 0) ?? 0;
  return (
    <div className="timeline">
      <button className="play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
      <div className="clock"><Flap text={clock(t)} len={8} size="m" /><span>{busyNow} of {fleet.toLocaleString()} cars out of the depot</span></div>
      <div className="track">
        <div className="chart-title">Trip origins by 5-minute block<span>{nowCount} now</span></div>
        <div className="yaxis"><span>{top.toLocaleString()}</span><span>{(top / 2).toLocaleString()}</span><span>0</span></div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          {[0.5, 1].map(f => <line key={f} className="grid" x1={0} x2={W} y1={H - f * H} y2={H - f * H} />)}
          {bars}
          <line className="now" x1={(t / 86400) * W} x2={(t / 86400) * W} y1={0} y2={H} />
        </svg>
        <input type="range" min={0} max={86399} step={60} value={t} onChange={e => seek(+e.target.value)} aria-label="Time of day" />
        <div className="ticks">{['12a', '3a', '6a', '9a', '12p', '3p', '6p', '9p', '12a'].map((x, i) => <span key={i}>{x}</span>)}</div>
      </div>
      <div className="side">
        <ul className="types">{types.labels.map((l, k) => <li key={l}><i style={{ background: types.colors[k] }} />{l}</li>)}</ul>
        <label className="speed">Speed
          <select value={speed} onChange={e => setSpeed(+e.target.value)}>{[30, 60, 120, 300, 600].map(s => <option key={s} value={s}>{s / 60 < 1 ? `${s} s` : `${s / 60} min`} per second</option>)}</select>
        </label>
      </div>
    </div>
  );
}
