import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { analyticsApi } from '../api/client.js';
import { StatusBadge } from './StatusBadge.jsx';

function KpiCard({ label, value, subtext }) {
  return (
    <div className="rounded-lg border border-[#E4E4E0] bg-white p-4">
      <div className="text-[11px] font-medium uppercase tracking-wider text-[#5C5C57]">
        {label}
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#141413] tabular-nums">
        {value}
      </div>
      <div className="mt-1 text-[11px] text-[#8A8A83] tabular-nums">{subtext}</div>
    </div>
  );
}

function TimelineSvgChart({ timeline = [] }) {
  const maxTotal = Math.max(1, ...timeline.map((b) => b.total || 0));
  const width = 760;
  const height = 180;
  const padTop = 14;
  const padBottom = 26;
  const chartHeight = height - padTop - padBottom;
  const count = Math.max(1, timeline.length);
  const slotWidth = width / count;
  const barWidth = Math.max(8, Math.min(20, slotWidth * 0.56));

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-48 w-full min-w-[540px]"
        role="img"
        aria-label="24-hour webhook event volume and anomalies"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = padTop + chartHeight * (1 - tick);
          return (
            <line
              key={tick}
              x1={0}
              y1={y}
              x2={width}
              y2={y}
              stroke="#E4E4E0"
              strokeWidth={1}
              strokeDasharray={tick === 0 ? undefined : '2 3'}
            />
          );
        })}

        {timeline.map((bucket, idx) => {
          const x = idx * slotWidth + (slotWidth - barWidth) / 2;
          const totalH = (bucket.total / maxTotal) * chartHeight;
          const anomalyCount = Math.min(
            bucket.total,
            (bucket.drifted || 0) + (bucket.invalidSig || 0)
          );
          const anomalyH = (anomalyCount / maxTotal) * chartHeight;
          const cleanH = Math.max(0, totalH - anomalyH);

          const yClean = padTop + chartHeight - totalH;
          const yAnomaly = padTop + chartHeight - anomalyH;

          return (
            <g key={bucket.timestamp}>
              <title>
                {`${bucket.label} UTC — Total: ${bucket.total}, Drifted: ${bucket.drifted}, Invalid Sig: ${bucket.invalidSig}`}
              </title>
              {cleanH > 0 && (
                <rect
                  x={x}
                  y={yClean}
                  width={barWidth}
                  height={cleanH}
                  rx={1.5}
                  fill="#18181B"
                />
              )}
              {anomalyH > 0 && (
                <rect
                  x={x}
                  y={yAnomaly}
                  width={barWidth}
                  height={anomalyH}
                  rx={1.5}
                  fill="#D97706"
                />
              )}
              {idx % 4 === 0 && (
                <text
                  x={x + barWidth / 2}
                  y={height - 6}
                  textAnchor="middle"
                  fill="#8A8A83"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {bucket.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function OutcomeBarsSvg({ summary }) {
  const rows = [
    {
      label: 'Verified Signatures',
      value: summary.verifiedCount || 0,
      total: Math.max(1, summary.totalEvents || 0),
      color: '#15803D',
    },
    {
      label: 'Schema Drifted',
      value: summary.driftedCount || 0,
      total: Math.max(1, summary.totalEvents || 0),
      color: '#B45309',
    },
    {
      label: 'Invalid Signatures',
      value: summary.invalidSigCount || 0,
      total: Math.max(1, summary.totalEvents || 0),
      color: '#B91C1C',
    },
    {
      label: 'Successful Replays',
      value: summary.successfulDeliveries || 0,
      total: Math.max(1, summary.totalDeliveries || 0),
      color: '#1D4ED8',
    },
  ];

  return (
    <div className="space-y-3.5">
      {rows.map((row) => {
        const pct = row.total ? Math.round((row.value / row.total) * 100) : 0;
        return (
          <div key={row.label}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#141413]">{row.label}</span>
              <span className="font-mono text-[11px] text-[#5C5C57] tabular-nums">
                {row.value} / {row.total === 1 && row.value === 0 ? 0 : row.total} ({pct}%)
              </span>
            </div>
            <svg viewBox="0 0 320 8" className="mt-1.5 h-2 w-full" preserveAspectRatio="none">
              <rect x={0} y={0} width={320} height={8} rx={4} fill="#F1F1EE" />
              <rect
                x={0}
                y={0}
                width={(Math.min(100, pct) / 100) * 320}
                height={8}
                rx={4}
                fill={row.color}
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

export function AnalyticsView({ endpoints = [] }) {
  const [selectedEndpointId, setSelectedEndpointId] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchAnalytics = async (epId = selectedEndpointId) => {
    setLoading(true);
    setError('');
    try {
      const res = await analyticsApi.overview(epId);
      setData(res);
    } catch (err) {
      setError(err?.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics(selectedEndpointId);
  }, [selectedEndpointId]);

  const summary = data?.summary || {};
  const timeline = data?.timeline || [];
  const breakdown = data?.endpointBreakdown || [];

  return (
    <div className="h-[calc(100vh-48px)] overflow-y-auto bg-[#F7F7F5] p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-semibold text-[#141413]">Operational Telemetry</h1>
            <p className="mt-0.5 text-xs text-[#5C5C57]">
              Signature verification pass rates, schema drift incidence, and replay delivery latency.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedEndpointId}
              onChange={(e) => setSelectedEndpointId(e.target.value)}
              className="rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs text-[#141413] outline-none focus:border-[#18181B]"
            >
              <option value="">All Endpoints</option>
              {endpoints.map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => fetchAnalytics(selectedEndpointId)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F1F1EE]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#5C5C57] ${loading ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Total Events"
            value={summary.totalEvents ?? 0}
            subtext={`${summary.events24h ?? 0} captured in last 24h`}
          />
          <KpiCard
            label="Verified Signature Rate"
            value={`${summary.verifiedRate ?? 0}%`}
            subtext={`${summary.verifiedCount ?? 0} verified · ${summary.invalidSigCount ?? 0} invalid`}
          />
          <KpiCard
            label="Schema Drift Rate"
            value={`${summary.driftRate ?? 0}%`}
            subtext={`${summary.driftedCount ?? 0} events drifted from baseline`}
          />
          <KpiCard
            label="P95 Replay Latency"
            value={`${summary.latencyP95Ms ?? 0} ms`}
            subtext={`P50: ${summary.latencyP50Ms ?? 0} ms · ${summary.deliverySuccessRate ?? 0}% 2xx rate`}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-lg border border-[#E4E4E0] bg-white p-5 lg:col-span-2">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5C5C57]">
                  24h Ingestion Volume (UTC)
                </h2>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#5C5C57]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-[#18181B]" />
                  Clean Events
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-[#D97706]" />
                  Drift / Bad Sig
                </span>
              </div>
            </div>
            <TimelineSvgChart timeline={timeline} />
          </div>

          <div className="rounded-lg border border-[#E4E4E0] bg-white p-5">
            <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#5C5C57]">
              Signal & Replay Distribution
            </h2>
            <OutcomeBarsSvg summary={summary} />
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E4E4E0] bg-white">
          <div className="border-b border-[#E4E4E0] px-5 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5C5C57]">
              Endpoint Health Breakdown
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E0] bg-[#F1F1EE] text-[11px] font-medium uppercase tracking-wider text-[#5C5C57]">
                  <th className="px-4 py-2.5">Endpoint</th>
                  <th className="px-4 py-2.5">Provider</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Events</th>
                  <th className="px-4 py-2.5 text-right">Sig Pass</th>
                  <th className="px-4 py-2.5 text-right">Drifted</th>
                  <th className="px-4 py-2.5 text-right">Delivery 2xx</th>
                  <th className="px-4 py-2.5 text-right">Avg Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E0]">
                {breakdown.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-[#8A8A83]">
                      No endpoints available for telemetry breakdown.
                    </td>
                  </tr>
                ) : (
                  breakdown.map((row) => (
                    <tr key={row.endpointId} className="hover:bg-[#F7F7F5]">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-[#141413]">{row.name}</div>
                        <div className="font-mono text-[11px] text-[#8A8A83]">
                          /ingest/{row.slug}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] uppercase text-[#5C5C57]">
                        {row.providerPreset}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge
                          tone={row.status === 'active' ? 'green' : 'amber'}
                          label={row.status === 'active' ? 'Active' : 'Paused'}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {row.totalEvents}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {row.signaturePassRate}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {row.driftedCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {row.deliveryTotal > 0 ? `${row.deliverySuccessRate}%` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {row.deliveryTotal > 0 ? `${row.avgLatencyMs} ms` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
