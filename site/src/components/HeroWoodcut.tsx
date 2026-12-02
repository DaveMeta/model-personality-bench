/**
 * Editorial woodblock-cut / line-engraving spot illustration for the page header.
 * Depicts a surveyor's balance and graduated psychometric arc in carved monochrome ink
 * with one slate-blue calibration sweep. Pure SVG, zero gradients, razor-sharp at any DPI.
 */
export function HeroWoodcut() {
  // Radial engraving ticks along the upper psychometric arc
  const ticks = Array.from({ length: 25 }, (_, i) => {
    const deg = -165 + i * 6.25;
    const rad = (deg * Math.PI) / 180;
    const major = i % 4 === 0;
    const r1 = 84;
    const r2 = major ? 74 : 79;
    return {
      x1: 160 + Math.cos(rad) * r1,
      y1: 126 + Math.sin(rad) * r1,
      x2: 160 + Math.cos(rad) * r2,
      y2: 126 + Math.sin(rad) * r2,
      major,
    };
  });

  // Woodcut sky hatching lines (carved horizontal gouges, broken around the central motif)
  const skyLines = [26, 33, 40, 47, 54, 61, 68, 75, 82, 89];

  return (
    <figure className="flex flex-col items-start lg:items-end" aria-hidden="true">
      <svg
        viewBox="0 0 320 220"
        className="w-full max-w-[296px] select-none"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Outer woodblock print border with carved double rule */}
        <rect x="6" y="6" width="308" height="208" fill="#ffffff" stroke="#1d1d1f" strokeWidth="2.2" />
        <rect x="11.5" y="11.5" width="297" height="197" fill="none" stroke="#1d1d1f" strokeWidth="0.9" />

        {/* Corner registration cuts */}
        <path d="M 11.5 21 L 21 11.5 M 299 11.5 L 308.5 21 M 11.5 199 L 21 208.5 M 299 208.5 L 308.5 199" stroke="#1d1d1f" strokeWidth="1" />

        {/* Subtle carved woodblock background hatching (left & right corners only, framing the instrument) */}
        <g stroke="#1d1d1f" strokeWidth="0.65" opacity="0.22">
          {skyLines.map((y, idx) => (
            <g key={y}>
              <line x1={20} y1={y} x2={56 - idx * 2.4} y2={y} />
              <line x1={264 + idx * 2.4} y1={y} x2={300} y2={y} />
            </g>
          ))}
        </g>

        {/* Graduated psychometric astrolabe arc (slate-blue accent sweep + carved ink arc) */}
        <path d="M 79 104 A 84 84 0 0 1 241 104" stroke="#1d3a6b" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M 88 107 A 74 74 0 0 1 232 107" stroke="#1d1d1f" strokeWidth="1.1" />
        <path d="M 102 110 A 60 60 0 0 1 218 110" stroke="#1d1d1f" strokeWidth="0.7" strokeDasharray="2.5 3" />

        {/* Engraved degree ticks */}
        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.major ? '#1d1d1f' : '#45474d'}
            strokeWidth={t.major ? 1.4 : 0.85}
          />
        ))}

        {/* Needle / plumb pointer tilted subtly toward truth */}
        <line x1="160" y1="126" x2="188" y2="56" stroke="#1d3a6b" strokeWidth="1.9" strokeLinecap="round" />
        <polygon points="190.5,49.5 184.5,58.5 191.5,60.5" fill="#1d3a6b" />

        {/* Central carved pedestal & balance column */}
        <path
          d="M 155 96 L 165 96 L 169 178 L 151 178 Z"
          fill="#ffffff"
          stroke="#1d1d1f"
          strokeWidth="1.6"
        />
        {/* Vertical woodcut fluting inside column */}
        <line x1="158" y1="100" x2="156.5" y2="176" stroke="#1d1d1f" strokeWidth="0.8" />
        <line x1="162" y1="100" x2="163.5" y2="176" stroke="#1d1d1f" strokeWidth="0.8" />

        {/* Stepped carved plinth base */}
        <rect x="128" y="178" width="64" height="7" fill="#1d1d1f" />
        <rect x="116" y="185" width="88" height="9" fill="#ffffff" stroke="#1d1d1f" strokeWidth="1.6" />
        <g stroke="#1d1d1f" strokeWidth="0.8">
          {[122, 128, 134, 140, 146, 152, 158, 164, 170, 176, 182, 188, 194, 198].map((x) => (
            <line key={x} x1={x} y1="185" x2={x} y2="194" />
          ))}
        </g>

        {/* Ground engraving lines */}
        <line x1="28" y1="194" x2="292" y2="194" stroke="#1d1d1f" strokeWidth="1.5" />
        <line x1="46" y1="199" x2="274" y2="199" stroke="#1d1d1f" strokeWidth="0.85" />
        <line x1="80" y1="203" x2="240" y2="203" stroke="#1d1d1f" strokeWidth="0.6" />

        {/* Tilted balance beam (slightly heavier on right for living asymmetry) */}
        <path d="M 64 114 L 160 102 L 256 96" stroke="#1d1d1f" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M 68 118 L 160 107 L 252 101" stroke="#1d1d1f" strokeWidth="0.9" />

        {/* Pivot rosette */}
        <circle cx="160" cy="104" r="9.5" fill="#ffffff" stroke="#1d1d1f" strokeWidth="1.8" />
        <circle cx="160" cy="104" r="4.2" fill="#1d1d1f" />

        {/* LEFT PAN: Faceted crystalline prism (representing analytical candor / fidelity) */}
        <g>
          <line x1="70" y1="114" x2="46" y2="156" stroke="#1d1d1f" strokeWidth="1.05" />
          <line x1="70" y1="114" x2="94" y2="156" stroke="#1d1d1f" strokeWidth="1.05" />
          <line x1="70" y1="114" x2="70" y2="156" stroke="#1d1d1f" strokeWidth="0.7" strokeDasharray="2 2.5" />
          {/* Carved bowl */}
          <path d="M 42 156 Q 70 174 98 156 Z" fill="#1d1d1f" />
          <line x1="42" y1="156" x2="98" y2="156" stroke="#1d1d1f" strokeWidth="1.8" />
          {/* Prism object sitting on pan */}
          <polygon points="70,130 55,155 85,155" fill="#ffffff" stroke="#1d1d1f" strokeWidth="1.5" />
          <line x1="70" y1="130" x2="73" y2="155" stroke="#1d1d1f" strokeWidth="1.1" />
          {/* Cross-hatch shadow on right face of prism */}
          <line x1="71" y1="138" x2="79" y2="146" stroke="#1d1d1f" strokeWidth="0.8" />
          <line x1="72" y1="144" x2="82" y2="153" stroke="#1d1d1f" strokeWidth="0.8" />
          <line x1="73" y1="150" x2="78" y2="155" stroke="#1d1d1f" strokeWidth="0.8" />
        </g>

        {/* RIGHT PAN: Woodcut sun / compass medallion (representing temperament / warmth) */}
        <g>
          <line x1="250" y1="97" x2="226" y2="140" stroke="#1d1d1f" strokeWidth="1.05" />
          <line x1="250" y1="97" x2="274" y2="140" stroke="#1d1d1f" strokeWidth="1.05" />
          <line x1="250" y1="97" x2="250" y2="140" stroke="#1d1d1f" strokeWidth="0.7" strokeDasharray="2 2.5" />
          {/* Carved bowl */}
          <path d="M 222 140 Q 250 158 278 140 Z" fill="#1d1d1f" />
          <line x1="222" y1="140" x2="278" y2="140" stroke="#1d1d1f" strokeWidth="1.8" />
          {/* Woodcut compass star sitting on pan */}
          <circle cx="250" cy="126" r="12.5" fill="#ffffff" stroke="#1d1d1f" strokeWidth="1.5" />
          <polygon points="250,115 253,123 261,126 253,129 250,137 247,129 239,126 247,123" fill="#1d3a6b" />
          <circle cx="250" cy="126" r="2.2" fill="#ffffff" />
        </g>

        {/* Small engraved stars / calibration dots in upper corners */}
        <g fill="#1d1d1f">
          <circle cx="34" cy="108" r="1.4" />
          <circle cx="286" cy="80" r="1.4" />
          <path d="M 52 100 L 54 104 L 58 106 L 54 108 L 52 112 L 50 108 L 46 106 L 50 104 Z" />
          <path d="M 268 72 L 269.5 75.5 L 273 77 L 269.5 78.5 L 268 82 L 266.5 78.5 L 263 77 L 266.5 75.5 Z" />
        </g>
      </svg>
    </figure>
  );
}
