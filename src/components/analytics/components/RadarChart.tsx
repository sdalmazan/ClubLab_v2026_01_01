import React from "react";

interface Dataset {
  label: string;
  values: Record<string, number | string>;
  color: string;
}

interface RadarChartProps {
  labels: { key: string; label: string }[];
  datasets: Dataset[];
  invertedKeys?: string[];
  size?: number;
}

/**
 * Custom SVG Radar Chart — Carbon/Telemetry editorial styling.
 * Pure SVG with crisp 1px grid rings, flat fills, zero neon glow filters.
 * Supports invertedKeys indicator (↓ mejor) when lower raw values map to higher scores.
 */
export const RadarChart: React.FC<RadarChartProps> = ({
  labels,
  datasets,
  invertedKeys = [],
  size = 400,
}) => {
  const totalPoints = labels.length;
  if (totalPoints < 3) {
    return (
      <div className="flex h-64 items-center justify-center text-xs font-mono uppercase tracking-wider text-slate-500">
        Se necesitan al menos 3 métricas para generar un gráfico de radar.
      </div>
    );
  }

  const invertedSet = new Set(invertedKeys);
  const padding = 68;
  const centerX = size / 2;
  const centerY = size / 2;
  const radius = (size - padding * 2) / 2;

  const gridLevels = [0.2, 0.4, 0.6, 0.8, 1.0];

  const getCoordinates = (index: number, value: number) => {
    const angle = (index * 2 * Math.PI) / totalPoints - Math.PI / 2;
    const factor = Math.min(100, Math.max(0, value)) / 100;
    const x = centerX + radius * Math.cos(angle) * factor;
    const y = centerY + radius * Math.sin(angle) * factor;
    return { x, y };
  };

  const getLabelAnchor = (index: number) => {
    const angle = (index * 2 * Math.PI) / totalPoints - Math.PI / 2;
    const cos = Math.cos(angle);
    if (cos > 0.1) return "start";
    if (cos < -0.1) return "end";
    return "middle";
  };

  return (
    <div className="flex flex-col items-center justify-center p-2">
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${size} ${size}`}
        className="max-w-[440px] overflow-visible"
      >
        {/* 1. Concentric grid polygons (clean hairline) */}
        {gridLevels.map((level, lvlIdx) => {
          const ringPoints = labels
            .map((_, idx) => {
              const p = getCoordinates(idx, level * 100);
              return `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`;
            })
            .join(" ") + " Z";
          return (
            <path
              key={`grid-${lvlIdx}`}
              d={ringPoints}
              fill="none"
              stroke={level === 1 ? "#334155" : "#1e293b"}
              strokeWidth={1}
              strokeDasharray={level < 1 ? "2,3" : undefined}
            />
          );
        })}

        {/* 2. Axis lines */}
        {labels.map((_, idx) => {
          const outerPoint = getCoordinates(idx, 100);
          return (
            <line
              key={`axis-${idx}`}
              x1={centerX}
              y1={centerY}
              x2={outerPoint.x}
              y2={outerPoint.y}
              stroke="#1e293b"
              strokeWidth={1}
            />
          );
        })}

        {/* 3. Scale ticks along top axis */}
        {[20, 60, 100].map((tick) => {
          const p = getCoordinates(0, tick);
          return (
            <text
              key={`tick-${tick}`}
              x={p.x + 5}
              y={p.y + 3}
              fill="#475569"
              fontSize={9}
              className="font-mono select-none"
            >
              {tick}
            </text>
          );
        })}

        {/* 4. Data polygons (flat, sharp, no neon blur) */}
        {datasets.map((dataset, dsIdx) => {
          const points = labels.map((label, idx) => {
            const val = Number(dataset.values[label.key]);
            return getCoordinates(idx, Number.isFinite(val) ? val : 0);
          });

          const pathData =
            points
              .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`)
              .join(" ") + " Z";

          return (
            <g key={`dataset-${dsIdx}`}>
              <path
                d={pathData}
                fill={dataset.color}
                fillOpacity={0.14}
                className="transition-all duration-200"
              />
              <path
                d={pathData}
                fill="none"
                stroke={dataset.color}
                strokeWidth={2}
                strokeLinejoin="round"
                className="transition-all duration-200"
              />
              {points.map((p, pIdx) => (
                <circle
                  key={`point-${dsIdx}-${pIdx}`}
                  cx={p.x}
                  cy={p.y}
                  r={3}
                  fill="#0b0f17"
                  stroke={dataset.color}
                  strokeWidth={1.75}
                />
              ))}
            </g>
          );
        })}

        {/* 5. Outer axis labels */}
        {labels.map((label, idx) => {
          const outerPoint = getCoordinates(idx, 100);
          const angle = (idx * 2 * Math.PI) / totalPoints - Math.PI / 2;
          const pushDistance = 16;
          const labelX = outerPoint.x + Math.cos(angle) * pushDistance;
          const labelY = outerPoint.y + Math.sin(angle) * pushDistance + 4;
          const isInverted = invertedSet.has(label.key);

          return (
            <text
              key={`label-${idx}`}
              x={labelX}
              y={labelY}
              fill="#cbd5e1"
              fontSize={10}
              fontWeight={600}
              textAnchor={getLabelAnchor(idx)}
              className="font-mono select-none uppercase tracking-tight"
            >
              {label.label}
              {isInverted ? (
                <tspan fill="#64748b" fontSize={9}>
                  {" "}
                  (↓)
                </tspan>
              ) : null}
            </text>
          );
        })}
      </svg>

      {/* 6. Flat editorial legend */}
      <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-slate-800/80 pt-3 w-full">
        {datasets.map((dataset, idx) => (
          <div key={`legend-${idx}`} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 border border-white/15"
              style={{ backgroundColor: dataset.color }}
            />
            <span className="text-[11px] font-mono font-medium text-slate-300">
              {dataset.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
export default RadarChart;
