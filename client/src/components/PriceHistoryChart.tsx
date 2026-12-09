import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';
import type { SaleEvaluationResult } from '@workbench/shared';
import type { PriceSnapshot } from '../api/client';

interface PriceHistoryChartProps {
  snapshots: PriceSnapshot[];
  evaluation: SaleEvaluationResult;
  targetPriceCents: number | null;
}

export function PriceHistoryChart({
  snapshots,
  evaluation,
  targetPriceCents,
}: PriceHistoryChartProps) {
  if (snapshots.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/40 text-sm text-slate-400">
        No price snapshots yet. Click &ldquo;Check Now&rdquo; or log a baseline price below.
      </div>
    );
  }

  const data = snapshots.map((s) => ({
    date: new Date(s.capturedAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    }),
    fullDate: new Date(s.capturedAt).toLocaleString(),
    price: Number((s.priceCents / 100).toFixed(2)),
    listPrice: s.listPriceCents != null ? Number((s.listPriceCents / 100).toFixed(2)) : null,
  }));

  const medianDollars =
    evaluation.medianCents != null ? Number((evaluation.medianCents / 100).toFixed(2)) : null;
  const p25Dollars =
    evaluation.p25Cents != null ? Number((evaluation.p25Cents / 100).toFixed(2)) : null;
  const targetDollars =
    targetPriceCents != null ? Number((targetPriceCents / 100).toFixed(2)) : null;

  return (
    <div className="h-56 w-full rounded-xl border border-slate-800 bg-slate-950/70 p-3">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis
            dataKey="date"
            stroke="#64748b"
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            minTickGap={20}
          />
          <YAxis
            stroke="#64748b"
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            tickFormatter={(v) => `$${v}`}
            domain={['auto', 'auto']}
            width={54}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              borderRadius: '0.75rem',
              fontSize: '12px',
            }}
            formatter={(val: unknown, name: string) => [
              `$${Number(val).toFixed(2)}`,
              name === 'price' ? 'Observed Price' : 'Retailer "List" Price',
            ]}
          />
          {medianDollars != null && (
            <ReferenceLine
              y={medianDollars}
              stroke="#38bdf8"
              strokeDasharray="5 5"
              label={{
                value: `90d Median $${medianDollars}`,
                position: 'insideTopRight',
                fill: '#38bdf8',
                fontSize: 10,
              }}
            />
          )}
          {p25Dollars != null && (
            <ReferenceLine
              y={p25Dollars}
              stroke="#a855f7"
              strokeDasharray="3 3"
              label={{
                value: `P25 $${p25Dollars}`,
                position: 'insideBottomRight',
                fill: '#c084fc',
                fontSize: 10,
              }}
            />
          )}
          {targetDollars != null && (
            <ReferenceLine
              y={targetDollars}
              stroke="#10b981"
              strokeDasharray="4 2"
              label={{
                value: `Target $${targetDollars}`,
                position: 'insideBottomLeft',
                fill: '#34d399',
                fontSize: 10,
              }}
            />
          )}
          <Line
            type="monotone"
            dataKey="listPrice"
            stroke="#f59e0b"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="price"
            stroke="#38bdf8"
            strokeWidth={2.5}
            dot={{ r: 2.5, fill: '#38bdf8' }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
