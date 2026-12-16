import { useEffect, useState } from 'react';
import {
  Anchor,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  RotateCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { JsonViewer } from './JsonViewer.jsx';
import { SchemaDriftDiff } from './SchemaDriftDiff.jsx';
import {
  StatusBadge,
  resolveDriftBadge,
  resolveHttpStatusTone,
  resolveSignatureBadge,
} from './StatusBadge.jsx';

export function EventInspector({
  event,
  deliveries = [],
  loadingDetail,
  onOpenReplay,
  onSetBaseline,
  settingBaseline,
  onDeleteEvent,
  onSimulateClick,
}) {
  const [activeTab, setActiveTab] = useState('payload');
  const [copiedId, setCopiedId] = useState(false);
  const [expandedDeliveryId, setExpandedDeliveryId] = useState(null);

  useEffect(() => {
    setExpandedDeliveryId(deliveries[0]?.id || null);
  }, [event?.id, deliveries]);

  if (!event) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center bg-[#F7F7F5] p-8 text-center">
        <div className="max-w-sm rounded-lg border border-[#E4E4E0] bg-white p-6">
          <h3 className="text-sm font-semibold text-[#141413]">No Webhook Selected</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5C5C57]">
            Select an incoming webhook event from the stream pane to inspect its raw payload, HMAC verification status, schema drift diff, and replay history.
          </p>
          {onSimulateClick && (
            <button
              type="button"
              onClick={onSimulateClick}
              className="mt-4 rounded-md bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#27272A]"
            >
              Simulate Webhook Event
            </button>
          )}
        </div>
      </main>
    );
  }

  const sigBadge = resolveSignatureBadge(event.signatureStatus);
  const driftBadge = resolveDriftBadge(event.driftStatus, event.driftDiffs?.length || 0);
  const headersEntries = Object.entries(event.headers || {}).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const canSetBaseline =
    event.driftStatus !== 'non_json' &&
    event.driftStatus !== 'baseline' &&
    event.parsedBody !== null;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(event.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1500);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <main className="flex flex-1 flex-col overflow-hidden bg-[#F7F7F5]">
      <div className="border-b border-[#E4E4E0] bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-[#E4E4E0] bg-[#F1F1EE] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#141413]">
                {event.method}
              </span>
              <h2 className="truncate font-mono text-sm font-semibold text-[#141413]">
                {event.eventType || 'untyped'}
              </h2>
              <StatusBadge tone={sigBadge.tone} label={sigBadge.label} />
              <StatusBadge tone={driftBadge.tone} label={driftBadge.label} />
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5C5C57]">
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1 font-mono hover:text-[#141413]"
                title="Copy Event ID"
              >
                <span>ID: {event.id}</span>
                {copiedId ? (
                  <Check className="h-3 w-3 text-[#15803D]" strokeWidth={1.75} />
                ) : (
                  <Copy className="h-3 w-3 text-[#8A8A83]" strokeWidth={1.75} />
                )}
              </button>
              <span className="font-mono tabular-nums">
                {new Date(event.receivedAt).toLocaleString()}
              </span>
              <span className="font-mono tabular-nums">IP: {event.sourceIp || 'unknown'}</span>
              <span className="font-mono tabular-nums">
                {event.payloadSizeBytes} bytes
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canSetBaseline && (
              <button
                type="button"
                disabled={settingBaseline}
                onClick={() => onSetBaseline(event.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7F7F5] disabled:opacity-60"
              >
                <Anchor className="h-3.5 w-3.5 text-[#5C5C57]" strokeWidth={1.75} />
                {settingBaseline ? 'Locking...' : 'Set as Baseline'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onDeleteEvent(event.id)}
              title="Delete event"
              className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E0] bg-white p-1.5 text-[#5C5C57] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={onOpenReplay}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#27272A]"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              Replay Event
              <kbd className="ml-0.5 rounded bg-[#27272A] px-1 font-mono text-[10px] text-[#D4D4D8]">
                r
              </kbd>
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 py-1.5 text-[11px] text-[#5C5C57]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#5C5C57]" strokeWidth={1.75} />
          <span>
            {event.signatureStatus === 'verified' &&
              'Cryptographic HMAC-SHA256 signature matched the exact raw request buffer.'}
            {event.signatureStatus === 'invalid' &&
              'Signature header digest did not match computed HMAC-SHA256 over the raw payload.'}
            {event.signatureStatus === 'missing' &&
              'Endpoint requires a signature header, but none was supplied on this request.'}
            {event.signatureStatus === 'not_configured' &&
              'Signature verification is disabled on this endpoint.'}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-1 border-t border-[#E4E4E0] pt-2.5">
          {[
            { id: 'payload', label: 'Payload' },
            {
              id: 'drift',
              label:
                event.driftDiffs?.length > 0
                  ? `Schema Drift (${event.driftDiffs.length})`
                  : 'Schema Drift',
            },
            { id: 'headers', label: `Headers (${headersEntries.length})` },
            { id: 'deliveries', label: `Deliveries (${deliveries.length})` },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors tabular-nums ${
                  active
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#5C5C57] hover:bg-[#F1F1EE] hover:text-[#141413]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {loadingDetail ? (
          <div className="h-48 animate-pulse rounded-md border border-[#E4E4E0] bg-white" />
        ) : (
          <>
            {activeTab === 'payload' && (
              <JsonViewer parsedBody={event.parsedBody} rawBody={event.rawBody} />
            )}

            {activeTab === 'drift' && (
              <SchemaDriftDiff
                driftStatus={event.driftStatus}
                driftDiffs={event.driftDiffs || []}
                onAcceptBaseline={canSetBaseline ? () => onSetBaseline(event.id) : null}
                accepting={settingBaseline}
              />
            )}

            {activeTab === 'headers' && (
              <div className="overflow-hidden rounded-md border border-[#E4E4E0] bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E4E0] bg-[#F1F1EE] text-[11px] font-medium uppercase tracking-wider text-[#5C5C57]">
                      <th className="w-1/3 px-3.5 py-2">Header</th>
                      <th className="px-3.5 py-2">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4E0] font-mono text-[12px]">
                    {headersEntries.map(([key, val]) => (
                      <tr key={key} className="hover:bg-[#F7F7F5]">
                        <td className="px-3.5 py-2 font-medium text-[#141413]">{key}</td>
                        <td className="break-all px-3.5 py-2 text-[#5C5C57]">{String(val)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'deliveries' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#5C5C57] tabular-nums">
                    {deliveries.length} replay {deliveries.length === 1 ? 'attempt' : 'attempts'} recorded
                  </span>
                  <button
                    type="button"
                    onClick={onOpenReplay}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F1F1EE]"
                  >
                    <RotateCw className="h-3.5 w-3.5 text-[#5C5C57]" strokeWidth={1.75} />
                    Replay Again
                  </button>
                </div>

                {deliveries.length === 0 ? (
                  <div className="rounded-md border border-[#E4E4E0] bg-white p-6 text-center">
                    <p className="text-xs font-medium text-[#141413]">No replay attempts yet</p>
                    <p className="mt-1 text-xs text-[#5C5C57]">
                      Click Replay Event to forward or mutate this webhook against a target endpoint.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {deliveries.map((attempt) => {
                      const isExpanded = expandedDeliveryId === attempt.id;
                      const tone = resolveHttpStatusTone(
                        attempt.responseStatus,
                        attempt.outcome
                      );

                      return (
                        <div
                          key={attempt.id}
                          className="overflow-hidden rounded-md border border-[#E4E4E0] bg-white"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDeliveryId(isExpanded ? null : attempt.id)
                            }
                            className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-[#F7F7F5]"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {isExpanded ? (
                                <ChevronDown
                                  className="h-3.5 w-3.5 shrink-0 text-[#8A8A83]"
                                  strokeWidth={1.75}
                                />
                              ) : (
                                <ChevronRight
                                  className="h-3.5 w-3.5 shrink-0 text-[#8A8A83]"
                                  strokeWidth={1.75}
                                />
                              )}
                              <StatusBadge
                                mono
                                tone={tone}
                                label={
                                  attempt.responseStatus
                                    ? `${attempt.responseStatus} ${attempt.outcome}`
                                    : attempt.outcome
                                }
                              />
                              <span className="truncate font-mono text-xs text-[#141413]">
                                {attempt.targetUrl}
                              </span>
                              {attempt.isModifiedPayload && (
                                <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-medium text-[#1D4ED8]">
                                  Modified
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3 font-mono text-[11px] text-[#5C5C57] tabular-nums">
                              <span>{attempt.latencyMs} ms</span>
                              <span>{new Date(attempt.attemptedAt).toLocaleTimeString()}</span>
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="space-y-3 border-t border-[#E4E4E0] bg-[#F7F7F5] p-3.5">
                              {attempt.errorMessage && (
                                <div className="rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-mono text-xs text-[#B91C1C]">
                                  {attempt.errorMessage}
                                </div>
                              )}

                              <div>
                                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5C5C57]">
                                  Response Headers
                                </div>
                                <pre className="max-h-32 overflow-auto rounded border border-[#E4E4E0] bg-white p-2.5 font-mono text-[11px] text-[#141413]">
                                  {JSON.stringify(attempt.responseHeaders || {}, null, 2)}
                                </pre>
                              </div>

                              <div>
                                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5C5C57]">
                                  Response Body
                                </div>
                                <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all rounded border border-[#E4E4E0] bg-white p-2.5 font-mono text-[11px] text-[#141413]">
                                  {attempt.responseBody || '(empty response body)'}
                                </pre>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
