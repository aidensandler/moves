/** Split-flap characters: each tile remounts (and plays its flip) when its character changes. */
export default function Flap({ text, len, size = 'm' }: { text: string; len?: number; size?: 's' | 'm' | 'l' }) {
  const s = (len ? text.toUpperCase().padEnd(len).slice(0, len) : text.toUpperCase()).split('');
  return (
    <span className={`flaps flaps-${size}`} aria-label={text}>
      {s.map((c, i) => <span key={`${i}-${c}`} className={`flap${c === ' ' ? ' blank' : ''}`} aria-hidden>{c === ' ' ? '\u00a0' : c}</span>)}
    </span>
  );
}
