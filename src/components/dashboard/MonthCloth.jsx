const CELL = 20;
const EDGE = 9;

const diamond = (cx, cy, r) => `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;

/**
 * "O pano do mês": the month woven as a capulana. Every diamond is one day and its area is
 * what was spent that day. Today is the only gold one, because Mwanga means light.
 */
export default function MonthCloth({ days, label }) {
  const columns = Math.ceil(days.length / 2);
  const width = columns * CELL;
  const height = 2 * CELL + 2 * EDGE;
  const teeth = Array.from({ length: columns * 2 }, (_, i) => i * (CELL / 2));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="block w-full max-w-2xl rounded-lg">
      <rect width={width} height={height} fill="var(--color-ocean)" />
      <g fill="var(--color-sand)" opacity="0.85">
        {teeth.map(x => (
          <path key={x} d={`M${x} 0h${CELL / 2}l-${CELL / 4} 5ZM${x} ${height}h${CELL / 2}l-${CELL / 4} -5Z`} />
        ))}
      </g>
      {days.map((day, i) => {
        const cx = (i % columns) * CELL + CELL / 2;
        const cy = EDGE + Math.floor(i / columns) * CELL + CELL / 2;
        const today = day.state === 'today';
        const future = day.state === 'future';
        return (
          <g key={day.date}>
            <path
              d={diamond(cx, cy, 9)}
              fill="none"
              stroke={today ? 'var(--color-gold-light)' : 'var(--color-sand)'}
              strokeWidth={today ? 1.6 : 0.7}
              opacity={today ? 1 : future ? 0.22 : 0.5}
            />
            {!future && (
              <path
                d={diamond(cx, cy, day.amount > 0 ? Math.max(1.8, day.scale * 7.4) : 0.9)}
                fill={today ? 'var(--color-gold-light)' : 'var(--color-sand)'}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
