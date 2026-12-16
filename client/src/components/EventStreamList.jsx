import { Search, X } from 'lucide-react';
import {
  StatusBadge,
  resolveDriftBadge,
  resolveHttpStatusTone,
  resolveSignatureBadge,
} from './StatusBadge.jsx';

export function formatRelativeTime(dateInput) {
  if (!dateInput) return '—';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000));
  if (diffSeconds < 5) return 'just now';
  if (diffSeconds < 60) return `${diffSeconds}s ago`;
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'drifted', label: 'Drifted' },
  { id: 'invalid_sig', label: 'Bad Sig' },
];

export function EventStreamList({
  events,
  loading,
  selectedEventId,
  onSelectEvent,
  searchQuery,
  onSearchChange,
  activeFilter,
  onFilterChange,
  searchInputRef,
  onSimulateClick,
}) {
  return (
    <section className="flex h-full w-full flex-col border-r border-[#E4E4E0] bg-white md:w-[360px] md:shrink-0">
      <div className="space-y-2 border-b border-[#E4E4E0] p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A8A83]"
            strokeWidth={1.75}
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by event type or body..."
            className="w-full rounded-md border border-[#E4E4E0] bg-[#F7F7F5] py-1.5 pl-8 pr-12 text-xs text-[#141413] placeholder:text-[#8A8A83] outline-none focus:border-[#18181B] focus:bg-white"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#8A8A83] hover:text-[#141413]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-[#E4E4E0] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#8A8A83]">
              /
            </kbd>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {FILTERS.map((filter) => {
              const active = activeFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => onFilterChange(filter.id)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : 'border-[#E4E4E0] bg-white text-[#5C5C57] hover:bg-[#F7F7F5] hover:text-[#141413]'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          <span className="font-mono text-[11px] text-[#8A8A83] tabular-nums">
            {events.length} {events.length === 1 ? 'event' : 'events'}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#E4E4E0]">
        {loading ? (
          <div className="space-y-2 p-3">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-14 animate-pulse rounded-md border border-[#E4E4E0] bg-[#F7F7F5]"
              />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-xs font-medium text-[#141413]">No matching webhook events</p>
            <p className="mt-1 text-xs text-[#5C5C57]">
              Send a POST request to the ingest URL or fire a simulated event.
            </p>
            {onSimulateClick && (
              <button
                type="button"
                onClick={onSimulateClick}
                className="mt-3 rounded-md border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F1F1EE]"
              >
                Simulate Event
              </button>
            )}
          </div>
        ) : (
          events.map((ev) => {
            const selected = ev.id === selectedEventId;
            const sigBadge = resolveSignatureBadge(ev.signatureStatus);
            const driftBadge = resolveDriftBadge(ev.driftStatus, ev.driftDiffs?.length || 0);
            const latest = ev.latestDelivery;

            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelectEvent(ev.id)}
                className={`w-full border-l-2 px-3.5 py-2.5 text-left transition-colors ${
                  selected
                    ? 'border-l-[#18181B] bg-[#F1F1EE]'
                    : 'border-l-transparent bg-white hover:bg-[#F7F7F5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[12px] font-medium text-[#141413]">
                    {ev.eventType || 'untyped'}
                  </span>
                  <span
                    className="shrink-0 font-mono text-[11px] text-[#8A8A83] tabular-nums"
                    title={new Date(ev.receivedAt).toISOString()}
                  >
                    {formatRelativeTime(ev.receivedAt)}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    <StatusBadge tone={sigBadge.tone} label={sigBadge.label} />
                    <StatusBadge tone={driftBadge.tone} label={driftBadge.label} />
                    {latest && (
                      <StatusBadge
                        mono
                        tone={resolveHttpStatusTone(latest.responseStatus, latest.outcome)}
                        label={
                          latest.responseStatus
                            ? `${latest.responseStatus}`
                            : latest.outcome
                        }
                      />
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-[#8A8A83] tabular-nums">
                    {formatBytes(ev.payloadSizeBytes)}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="hidden items-center justify-between border-t border-[#E4E4E0] bg-[#F7F7F5] px-3 py-1.5 text-[10px] text-[#8A8A83] md:flex">
        <span>
          <kbd className="rounded border border-[#E4E4E0] bg-white px-1 font-mono">j</kbd>/
          <kbd className="rounded border border-[#E4E4E0] bg-white px-1 font-mono">k</kbd> navigate
        </span>
        <span>
          <kbd className="rounded border border-[#E4E4E0] bg-white px-1 font-mono">r</kbd> replay
        </span>
      </div>
    </section>
  );
}
