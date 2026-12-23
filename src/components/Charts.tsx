import { formatINR } from '../lib/poultry';

export function CashflowBarChart({
  data
}: {
  data: { date: string; income: number; expense: number; eggs: number }[];
}) {
  const maxVal = Math.max(100, ...data.map((d) => Math.max(d.income, d.expense)));
  const maxEggs = Math.max(10, ...data.map((d) => d.eggs));
  const width = 340;
  const height = 135;
  const padBottom = 22;
  const plotH = height - padBottom - 10;
  const slotW = width / Math.max(1, data.length);

  const eggPoints = data
    .map((d, idx) => {
      const x = idx * slotW + slotW / 2;
      const y = 10 + plotH - (d.eggs / maxEggs) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div style={{ width: '100%' }}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="10-day income, expense, and egg trend">
        <line x1="0" y1={plotH + 10} x2={width} y2={plotH + 10} stroke="#D1DFCE" strokeWidth="1" />
        {data.map((d, idx) => {
          const x = idx * slotW + 4;
          const barW = Math.max(4, slotW / 2 - 5);
          const incH = (d.income / maxVal) * plotH;
          const expH = (d.expense / maxVal) * plotH;
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={10 + plotH - incH}
                width={barW}
                height={incH}
                rx="2"
                fill="#15803D"
                opacity="0.9"
              />
              <rect
                x={x + barW + 2}
                y={10 + plotH - expH}
                width={barW}
                height={expH}
                rx="2"
                fill="#DC2626"
                opacity="0.82"
              />
              <text
                x={idx * slotW + slotW / 2}
                y={height - 5}
                textAnchor="middle"
                fontSize="8.5"
                fill="#4B5E52"
              >
                {d.date.slice(5)}
              </text>
            </g>
          );
        })}
        {data.some((d) => d.eggs > 0) && (
          <polyline
            fill="none"
            stroke="#A16207"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={eggPoints}
          />
        )}
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, fontSize: '0.73rem', color: 'var(--muted)', marginTop: 6 }}>
        <span><span className="swatch" style={{ background: '#15803D' }} />Income ({formatINR(data.reduce((s, d) => s + d.income, 0))})</span>
        <span><span className="swatch" style={{ background: '#DC2626' }} />Expense ({formatINR(data.reduce((s, d) => s + d.expense, 0))})</span>
        <span><span className="swatch" style={{ background: '#A16207' }} />Eggs ({data.reduce((s, d) => s + d.eggs, 0)})</span>
      </div>
    </div>
  );
}

export function HorizontalBreakdown({
  items,
  color = '#DC2626',
  unit = ''
}: {
  items: { label: string; value: number }[];
  color?: string;
  unit?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="list-stack" style={{ gap: 8 }}>
      {items.map((item) => (
        <div key={item.label}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 600 }}>
            <span>{item.label}</span>
            <span>{item.value}{unit}</span>
          </div>
          <div style={{ height: 8, background: 'var(--surface-alt)', borderRadius: 99, overflow: 'hidden', marginTop: 4 }}>
            <div
              style={{
                width: `${Math.max(4, (item.value / max) * 100)}%`,
                height: '100%',
                background: color,
                borderRadius: 99
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
