import { CheckCircle2, FileWarning, GitCompare, Plus, Minus, RefreshCw } from 'lucide-react';

const CHANGE_META = {
  added: {
    symbol: '+',
    label: 'Added',
    pill: 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]',
    Icon: Plus,
  },
  removed: {
    symbol: '-',
    label: 'Removed',
    pill: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
    Icon: Minus,
  },
  type_changed: {
    symbol: '~',
    label: 'Type Changed',
    pill: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
    Icon: RefreshCw,
  },
};

export function SchemaDriftDiff({
  driftStatus,
  driftDiffs = [],
  onAcceptBaseline,
  accepting = false,
}) {
  if (driftStatus === 'non_json') {
    return (
      <div className="rounded-md border border-[#E4E4E0] bg-white p-5">
        <div className="flex items-start gap-3">
          <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-[#8A8A83]" strokeWidth={1.75} />
          <div>
            <h3 className="text-xs font-semibold text-[#141413]">Non-JSON Payload</h3>
            <p className="mt-1 text-xs text-[#5C5C57]">
              Schema drift detection only inspects valid JSON payloads. Raw body and headers remain captured for inspection and replay.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (driftStatus === 'baseline') {
    return (
      <div className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] p-4">
        <div className="flex items-start gap-2.5">
          <GitCompare className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" strokeWidth={1.75} />
          <div>
            <h3 className="text-xs font-semibold text-[#1D4ED8]">Active Schema Baseline</h3>
            <p className="mt-1 text-xs text-[#1E40AF]">
              This event defines the canonical field-path type contract for this endpoint. Subsequent JSON deliveries are compared against it automatically.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!driftDiffs || driftDiffs.length === 0 || driftStatus === 'clean') {
    return (
      <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] p-4">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" strokeWidth={1.75} />
          <div>
            <h3 className="text-xs font-semibold text-[#15803D]">Zero Schema Drift</h3>
            <p className="mt-1 text-xs text-[#166534]">
              Every field path and JSON value type matches the endpoint baseline schema.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border border-[#E4E4E0] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E0] bg-[#FFFBEB] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#B45309]" aria-hidden="true" />
          <span className="text-xs font-semibold text-[#B45309] tabular-nums">
            {driftDiffs.length} {driftDiffs.length === 1 ? 'structural difference' : 'structural differences'} detected
          </span>
        </div>

        {onAcceptBaseline && (
          <button
            type="button"
            onClick={onAcceptBaseline}
            disabled={accepting}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#18181B] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#27272A] disabled:opacity-60"
          >
            {accepting ? 'Updating...' : 'Accept as New Baseline'}
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E4E4E0] bg-[#F1F1EE] text-[11px] font-medium uppercase tracking-wider text-[#5C5C57]">
              <th className="px-3.5 py-2">Change</th>
              <th className="px-3.5 py-2">Field Path</th>
              <th className="px-3.5 py-2">Expected Type</th>
              <th className="px-3.5 py-2">Actual Type</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E4E0]">
            {driftDiffs.map((diff) => {
              const meta = CHANGE_META[diff.changeType] || CHANGE_META.type_changed;
              const Icon = meta.Icon;

              return (
                <tr key={`${diff.changeType}-${diff.path}`} className="hover:bg-[#F7F7F5]">
                  <td className="whitespace-nowrap px-3.5 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium ${meta.pill}`}
                    >
                      <Icon className="h-3 w-3" strokeWidth={1.75} />
                      <span>{meta.symbol}</span>
                      <span>{meta.label}</span>
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-[12px] font-medium text-[#141413]">
                    {diff.path}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-[12px] text-[#5C5C57]">
                    {diff.expectedType || '—'}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-[12px] text-[#141413]">
                    {diff.actualType || '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
