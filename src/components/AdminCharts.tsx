import React, { useState } from 'react';
import type { ChartDatum } from '../utils/adminAnalytics';

interface InteractiveBarChartProps {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  emptyMessage: string;
  unitLabel?: string;
  selectedKey?: string | null;
  onSelect?: (datum: ChartDatum) => void;
}

export const InteractiveBarChart: React.FC<InteractiveBarChartProps> = ({
  title,
  subtitle,
  data,
  emptyMessage,
  unitLabel = '',
  selectedKey = null,
  onSelect,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const activeDatum = data.find((d) => d.key === (hoveredKey || selectedKey)) || null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#0B192C]">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {activeDatum ? (
          <div className="text-right shrink-0">
            <div className="text-sm font-extrabold font-mono tabular-nums text-[#0B192C]">
              {activeDatum.value}
              {unitLabel}
            </div>
            <div className="text-[11px] text-slate-500 max-w-[140px] truncate">
              {activeDatum.subLabel || activeDatum.label}
            </div>
          </div>
        ) : (
          <div className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
            Total: {total}
          </div>
        )}
      </div>

      {data.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-end gap-2 h-44 pt-4 pb-1 px-1 border-b border-slate-200 overflow-x-auto">
            {data.map((d) => {
              const heightPct = Math.max(8, Math.round((d.value / maxVal) * 100));
              const isHighlighted = hoveredKey === d.key || selectedKey === d.key;
              return (
                <button
                  key={d.key}
                  type="button"
                  onMouseEnter={() => setHoveredKey(d.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onFocus={() => setHoveredKey(d.key)}
                  onBlur={() => setHoveredKey(null)}
                  onClick={() => onSelect?.(d)}
                  className="group flex flex-1 min-w-[42px] h-full flex-col items-center justify-end gap-1.5 focus:outline-none"
                  aria-label={`${d.label}: ${d.value}${unitLabel}`}
                >
                  <span
                    className={`text-[11px] font-mono tabular-nums font-bold transition ${
                      isHighlighted ? 'text-[#0B192C]' : 'text-slate-500'
                    }`}
                  >
                    {d.value}
                  </span>
                  <div
                    className={`w-full max-w-[44px] rounded-t-lg transition-all duration-200 ${
                      isHighlighted ? 'opacity-100 ring-2 ring-[#0B192C]/30' : 'opacity-85 hover:opacity-100'
                    }`}
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: d.color,
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="flex items-start gap-2 px-1 overflow-x-auto">
            {data.map((d) => (
              <div
                key={d.key}
                className="flex-1 min-w-[42px] text-center text-[10px] font-medium text-slate-600 leading-tight truncate"
                title={d.label}
              >
                {d.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const InteractiveHorizontalBarChart: React.FC<InteractiveBarChartProps> = ({
  title,
  subtitle,
  data,
  emptyMessage,
  unitLabel = '',
  selectedKey = null,
  onSelect,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#0B192C]">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
          Total: {total}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.map((d) => {
            const widthPct = Math.max(4, Math.round((d.value / maxVal) * 100));
            const sharePct = total > 0 ? Math.round((d.value / total) * 100) : 0;
            const isActive = hoveredKey === d.key || selectedKey === d.key;
            return (
              <button
                key={d.key}
                type="button"
                onMouseEnter={() => setHoveredKey(d.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => onSelect?.(d)}
                className={`w-full text-left rounded-lg px-2 py-1.5 transition ${
                  isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span className="font-semibold text-[#0B192C] truncate">
                    {d.subLabel || d.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 shrink-0">
                    {d.value}
                    {unitLabel} ({sharePct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${widthPct}%`, backgroundColor: d.color }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface DonutChartProps {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  centerValue: string;
  centerLabel: string;
  emptyMessage: string;
}

export const InteractiveDonutChart: React.FC<DonutChartProps> = ({
  title,
  subtitle,
  data,
  centerValue,
  centerLabel,
  emptyMessage,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const segments = data.reduce<
    { datum: ChartDatum; dashLength: number; offset: number }[]
  >((acc, datum) => {
    const prevUsed = acc.reduce((s, item) => s + item.dashLength, 0);
    const dashLength = total > 0 ? (datum.value / total) * circumference : 0;
    acc.push({ datum, dashLength, offset: -prevUsed });
    return acc;
  }, []);

  const hovered = data.find((d) => d.key === hoveredKey) || null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-[#0B192C]">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>

      {total === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
          {emptyMessage}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label={title}>
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="18"
              />
              {segments.map(({ datum, dashLength, offset }) => {
                const isActive = hoveredKey === datum.key;
                return (
                  <circle
                    key={datum.key}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={datum.color}
                    strokeWidth={isActive ? 22 : 18}
                    strokeDasharray={`${dashLength} ${circumference}`}
                    strokeDashoffset={offset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredKey(datum.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
              <span className="text-lg font-extrabold font-mono tabular-nums text-[#0B192C] leading-none">
                {hovered ? hovered.value : centerValue}
              </span>
              <span className="text-[10px] font-semibold text-slate-500 mt-1 leading-tight">
                {hovered ? hovered.label : centerLabel}
              </span>
            </div>
          </div>

          <ul className="flex-1 min-w-0 w-full space-y-1.5">
            {data.map((d) => {
              const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
              return (
                <li
                  key={d.key}
                  onMouseEnter={() => setHoveredKey(d.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs transition cursor-default ${
                    hoveredKey === d.key ? 'bg-slate-100' : ''
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: d.color }}
                    />
                    <span className="truncate font-medium text-slate-700">{d.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 shrink-0">
                    {d.value} ({pct}%)
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
