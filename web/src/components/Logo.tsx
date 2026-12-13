/** [City]MOVES mark: the front of a bus, black on Princeton orange, with tiger stripes across the roof. */
export default function Logo({ size = 34, label = 'MOVES logo' }: { size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label}>
      <rect x="1" y="1" width="62" height="62" rx="12" fill="#E77500" stroke="#000" strokeWidth="2" />
      {/* bus body */}
      <path d="M14 18c0-5 4-8 9-8h18c5 0 9 3 9 8v28a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4Z" fill="#000" />
      {/* tiger stripes on the roof */}
      <path d="M21 10.6 25 17h3.4l-3.6-6.4ZM29.6 10h4.8l-.9 7h-3Z M39 10.6 35 17h3.4l3.6-6.4Z" fill="#E77500" />
      {/* windshield, split */}
      <rect x="18" y="20" width="12.6" height="13" rx="2" fill="#E77500" />
      <rect x="33.4" y="20" width="12.6" height="13" rx="2" fill="#E77500" />
      {/* headlights and bumper */}
      <circle cx="21.5" cy="41" r="3.2" fill="#FFF" /><circle cx="42.5" cy="41" r="3.2" fill="#FFF" />
      <rect x="28" y="39.5" width="8" height="3" rx="1.5" fill="#E77500" />
      {/* wheels */}
      <rect x="17" y="50" width="7" height="6" rx="2" fill="#000" /><rect x="40" y="50" width="7" height="6" rx="2" fill="#000" />
    </svg>
  );
}
