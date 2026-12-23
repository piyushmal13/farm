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
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <line x1="0" y1={plotH + 10} x2={width} y2={plotH + 10} stroke="#d8e2d5" strokeWidth="1" />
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
                fill="#16a34a"
                opacity="0.88"
              />
              <rect
                x={x + barW + 2}
                y={10 + plotH - expH}
                width={barW}
                height={expH}
                rx="2"
                fill="#dc2626"
                opacity="0.78"
              />
              <text
                x={idx * slotW + slotW / 2}
                y={height - 5}
                textAnchor="middle"
                fontSize="8.5"
                fill="#526356"
              >
                {d.date.slice(5)}
              </text>
            </g>
          );
        })}
        {data.some((d) => d.eggs > 0) && (
          <polyline
            fill="none"
            stroke="#d97706"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={eggPoints}
          />
        )}
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--muted)', marginTop: 4 }}>
        <span>🟢 Income ({formatINR(data.reduce((s, d) => s + d.income, 0))})</span>
        <span>🔴 Expense ({formatINR(data.reduce((s, d) => s + d.expense, 0))})</span>
        <span>🟠 Eggs ({data.reduce((s, d) => s + d.eggs, 0)})</span>
      </div>
    </div>
  );
}

export function HorizontalBreakdown({
  items,
  color = '#b91c1c',
  unit = ''
}: {
  items: { label: string; value: number }[];
  color?: string;
  unit?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="list-stack" style={{ gap: 6 }}>
      {items.map((item) => (
        <div key={item.label}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 600 }}>
            <span>{item.label}</span>
            <span>{item.value}{unit}</span>
          </div>
          <div style={{ height: 7, background: 'var(--surface-alt)', borderRadius: 99, overflow: 'hidden', marginTop: 3 }}>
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
