import { fmtTime } from '../fleet';
interface P { t: number; seek: (t: number) => void; playing: boolean; setPlaying: (b: boolean) => void; speed: number; setSpeed: (s: number) => void; busy: number[]; fleet: number }
/** The clock's track is the day's busy-car curve, so the school peaks are visible while scrubbing. */
export default function Timeline({ t, seek, playing, setPlaying, speed, setSpeed, busy, fleet }: P) {
  const W = 1000, H = 54, max = Math.max(fleet, 1);
  const path = 'M0,' + H + ' ' + busy.map((b, i) => `L${(i / 288) * W},${H - (b / max) * (H - 4)}`).join(' ') + ` L${W},${H} Z`;
  const busyNow = busy[Math.min(287, Math.floor(t / 300))] ?? 0;
  return (
    <div className="timeline">
      <button className="play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
      <div className="clock"><strong>{fmtTime(t)}</strong><span>{busyNow} of {fleet.toLocaleString()} cars busy</span></div>
      <div className="track">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden><path d={path} /><line x1={(t / 86400) * W} x2={(t / 86400) * W} y1={0} y2={H} /></svg>
        <input type="range" min={0} max={86399} step={60} value={t} onChange={e => seek(+e.target.value)} aria-label="Time of day" />
        <div className="ticks">{['12a', '6a', '12p', '6p', '12a'].map((x, i) => <span key={i}>{x}</span>)}</div>
      </div>
      <label className="speed">Speed
        <select value={speed} onChange={e => setSpeed(+e.target.value)}>{[30, 60, 120, 300, 600].map(s => <option key={s} value={s}>{s / 60 < 1 ? `${s} s` : `${s / 60} min`} per second</option>)}</select>
      </label>
    </div>
  );
}
