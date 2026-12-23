import { useId } from 'react';
import { formatINR, getGavranBenchmarks } from '../lib/poultry';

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

const GAVRAN_CURVE_DAYS = [0, 7, 14, 21, 28, 35, 42, 49, 56, 63, 70, 77, 84, 90] as const;
const GAVRAN_AXIS_DAYS = [0, 21, 42, 56, 75, 90] as const;

export function GrowthCurveChart({
  ageDays,
  actualWeightG,
  targetWeightG
}: {
  ageDays: number;
  actualWeightG: number;
  targetWeightG: number;
}) {
  const gradId = useId();
  const safeAge = Number.isFinite(ageDays) ? Math.max(0, ageDays) : 0;
  const clampedAge = Math.min(90, safeAge);
  const safeActual = Number.isFinite(actualWeightG) && actualWeightG > 0 ? actualWeightG : 0;
  const safeTarget =
    Number.isFinite(targetWeightG) && targetWeightG > 0
      ? targetWeightG
      : getGavranBenchmarks(safeAge).targetWeightG;

  const curvePoints = GAVRAN_CURVE_DAYS.map((day) => ({
    day,
    weightG: getGavranBenchmarks(day).targetWeightG
  }));

  const rawMax = Math.max(1500, safeActual * 1.12, safeTarget * 1.12);
  let maxWeight = 1500;
  let yTicks = [0, 500, 1000, 1500];
  if (rawMax > 1500) {
    const tickStep = Math.ceil(rawMax / 4 / 100) * 100;
    maxWeight = tickStep * 4;
    yTicks = [0, tickStep, tickStep * 2, tickStep * 3, maxWeight];
  }

  const width = 340;
  const height = 176;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 20;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xForDay = (day: number) => padLeft + (Math.min(90, Math.max(0, day)) / 90) * plotW;
  const yForWeight = (weightG: number) =>
    padTop + plotH - (Math.min(maxWeight, Math.max(0, weightG)) / maxWeight) * plotH;

  const polylinePts = curvePoints
    .map((pt) => `${xForDay(pt.day).toFixed(1)},${yForWeight(pt.weightG).toFixed(1)}`)
    .join(' ');
  const areaPath = `M ${xForDay(0).toFixed(1)},${(padTop + plotH).toFixed(1)} ${curvePoints
    .map((pt) => `L ${xForDay(pt.day).toFixed(1)},${yForWeight(pt.weightG).toFixed(1)}`)
    .join(' ')} L ${xForDay(90).toFixed(1)},${(padTop + plotH).toFixed(1)} Z`;

  const xCurrent = xForDay(clampedAge);
  const yActual = yForWeight(safeActual);
  const yTarget = yForWeight(safeTarget);

  const diffG = Math.round(safeActual - safeTarget);
  const ratio = safeTarget > 0 ? safeActual / safeTarget : 1;
  const statusColor =
    safeActual <= 0 ? '#4E6154' : ratio >= 0.95 ? '#15803D' : ratio >= 0.85 ? '#B45309' : '#DC2626';
  const statusLabel =
    safeActual <= 0
      ? 'No weight logged'
      : diffG === 0
        ? 'On target'
        : `${diffG > 0 ? '+' : ''}${diffG}g (${diffG > 0 ? '+' : ''}${Math.round((ratio - 1) * 100)}%)`;

  const placeCalloutLeft = clampedAge > 62;
  const calloutX = placeCalloutLeft ? xCurrent - 8 : xCurrent + 8;
  const calloutAnchor = placeCalloutLeft ? 'end' : 'start';
  const calloutY = Math.max(padTop + 9, Math.min(padTop + plotH - 4, yActual - 6));

  return (
    <div style={{ width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label={`Gavran Day 0 to 90 growth curve: Day ${Math.round(safeAge)} actual ${Math.round(safeActual)}g vs target ${Math.round(safeTarget)}g`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#15803D" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#15803D" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal weight gridlines */}
        {yTicks.map((tick) => {
          const y = yForWeight(tick);
          const isBase = tick === 0;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={isBase ? '#B8CCB4' : '#E3ECE0'}
                strokeWidth="1"
                strokeDasharray={isBase ? undefined : '2 3'}
              />
              <text
                x={padLeft - 5}
                y={y + 3}
                textAnchor="end"
                fontSize="8.5"
                fill="#4E6154"
              >
                {tick}g
              </text>
            </g>
          );
        })}

        {/* Brooding (0-21) / Grower (21-56) / Finisher (56-90) stage dividers */}
        {[21, 56].map((stageDay) => {
          const sx = xForDay(stageDay);
          return (
            <line
              key={stageDay}
              x1={sx}
              y1={padTop}
              x2={sx}
              y2={padTop + plotH}
              stroke="#D4E0D0"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          );
        })}
        <text x={(xForDay(0) + xForDay(21)) / 2} y={11} textAnchor="middle" fontSize="8" fontWeight="600" fill="#4E6154">
          Brooding
        </text>
        <text x={(xForDay(21) + xForDay(56)) / 2} y={11} textAnchor="middle" fontSize="8" fontWeight="600" fill="#4E6154">
          Grower
        </text>
        <text x={(xForDay(56) + xForDay(90)) / 2} y={11} textAnchor="middle" fontSize="8" fontWeight="600" fill="#4E6154">
          Finisher
        </text>

        {/* X-axis day ticks */}
        {GAVRAN_AXIS_DAYS.map((day) => (
          <text
            key={day}
            x={xForDay(day)}
            y={height - 6}
            textAnchor="middle"
            fontSize="8.5"
            fill="#4E6154"
          >
            D{day}
          </text>
        ))}

        {/* Standard Gavran Day 0-90 curve */}
        <path d={areaPath} fill={`url(#${gradId})`} />
        <polyline
          fill="none"
          stroke="#15803D"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePts}
        />

        {/* Current age vertical guide & actual vs target gap */}
        <line
          x1={xCurrent}
          y1={padTop}
          x2={xCurrent}
          y2={padTop + plotH}
          stroke="#94A3B8"
          strokeWidth="1"
          strokeDasharray="2 2"
          opacity="0.7"
        />
        {safeActual > 0 && Math.abs(yActual - yTarget) > 2 && (
          <line
            x1={xCurrent}
            y1={yTarget}
            x2={xCurrent}
            y2={yActual}
            stroke={statusColor}
            strokeWidth="2"
          />
        )}

        {/* Target marker on standard curve */}
        <circle
          cx={xCurrent}
          cy={yTarget}
          r="5.5"
          fill="#FFFFFF"
          stroke="#15803D"
          strokeWidth="1.8"
        />

        {/* Actual flock weight marker */}
        {safeActual > 0 && (
          <>
            <circle
              cx={xCurrent}
              cy={yActual}
              r="4"
              fill={statusColor}
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <text
              x={calloutX}
              y={calloutY}
              textAnchor={calloutAnchor}
              fontSize="9"
              fontWeight="700"
              fill={statusColor}
            >
              D{Math.round(safeAge)}: {Math.round(safeActual)}g
            </text>
          </>
        )}
      </svg>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 8,
          fontSize: '0.73rem',
          color: 'var(--muted)',
          marginTop: 6
        }}
      >
        <span>
          <span className="swatch" style={{ background: '#15803D' }} />
          Gavran Std (D{Math.round(safeAge)}: {Math.round(safeTarget)}g)
        </span>
        <span>
          <span className="swatch" style={{ background: statusColor }} />
          Actual: <strong style={{ color: statusColor }}>{Math.round(safeActual)}g</strong> • {statusLabel}
        </span>
      </div>
    </div>
  );
}
