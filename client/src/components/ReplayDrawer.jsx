import { useEffect, useMemo, useState } from 'react';
import { Send, X } from 'lucide-react';
import { StatusBadge, resolveHttpStatusTone } from './StatusBadge.jsx';

const MOCK_TARGETS = [
  { label: 'Healthy 200', url: '/api/mock-targets/healthy' },
  { label: 'Slow 200', url: '/api/mock-targets/slow' },
  { label: 'Flaky 500/200', url: '/api/mock-targets/flaky' },
  { label: 'Rate-Limited 429', url: '/api/mock-targets/rate-limited' },
];

export function ReplayDrawer({ isOpen, event, endpoint, onClose, onReplay }) {
  const initialBody = useMemo(() => {
    if (!event) return '';
    if (event.parsedBody !== null && event.parsedBody !== undefined) {
      return JSON.stringify(event.parsedBody, null, 2);
    }
    return event.rawBody || '';
  }, [event]);

  const [targetUrl, setTargetUrl] = useState('');
  const [payloadText, setPayloadText] = useState('');
  const [resign, setResign] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [resultAttempt, setResultAttempt] = useState(null);

  useEffect(() => {
    if (!isOpen || !event) return;
    setTargetUrl(endpoint?.targetUrl || '/api/mock-targets/healthy');
    setPayloadText(initialBody);
    setResign(true);
    setError('');
    setResultAttempt(null);
  }, [isOpen, event, endpoint, initialBody]);

  if (!isOpen || !event) return null;

  const isJsonEvent = event.parsedBody !== null && event.parsedBody !== undefined;
  let jsonSyntaxError = '';
  let parsedOverride;

  if (isJsonEvent || payloadText.trim().startsWith('{') || payloadText.trim().startsWith('[')) {
    try {
      parsedOverride = JSON.parse(payloadText);
    } catch (err) {
      jsonSyntaxError = err?.message || 'Invalid JSON syntax';
    }
  }

  const isModified = payloadText !== initialBody;

  const handleFormatJson = () => {
    if (parsedOverride !== undefined) {
      setPayloadText(JSON.stringify(parsedOverride, null, 2));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (jsonSyntaxError) return;

    setError('');
    setSending(true);
    try {
      const payload = {
        targetUrl: targetUrl.trim(),
        resign,
      };
      if (isModified) {
        payload.overridePayload =
          parsedOverride !== undefined ? parsedOverride : payloadText;
      }
      const attempt = await onReplay(event.id, payload);
      setResultAttempt(attempt);
    } catch (err) {
      setError(err?.message || 'Replay request failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#141413]/40">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#E4E4E0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E4E4E0] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#141413]">Replay Webhook Event</h2>
            <p className="mt-0.5 font-mono text-[11px] text-[#5C5C57]">
              {event.eventType} ({event.id})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#5C5C57] hover:bg-[#F1F1EE] hover:text-[#141413]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#141413]">Target URL</label>
            <input
              type="text"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="/api/mock-targets/healthy or https://..."
              className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 font-mono text-xs text-[#141413] outline-none focus:border-[#18181B]"
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#8A8A83]">Mock targets:</span>
              {MOCK_TARGETS.map((target) => {
                const selected = targetUrl === target.url;
                return (
                  <button
                    key={target.url}
                    type="button"
                    onClick={() => setTargetUrl(target.url)}
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      selected
                        ? 'border-[#18181B] bg-[#18181B] text-white'
                        : 'border-[#E4E4E0] bg-[#F7F7F5] text-[#5C5C57] hover:bg-[#F1F1EE] hover:text-[#141413]'
                    }`}
                  >
                    {target.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-[#141413]">Payload Body</label>
                {isModified && (
                  <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-medium text-[#1D4ED8]">
                    Modified
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {parsedOverride !== undefined && (
                  <button
                    type="button"
                    onClick={handleFormatJson}
                    className="text-[11px] font-medium text-[#5C5C57] hover:text-[#141413]"
                  >
                    Format JSON
                  </button>
                )}
                {isModified && (
                  <button
                    type="button"
                    onClick={() => setPayloadText(initialBody)}
                    className="text-[11px] font-medium text-[#5C5C57] hover:text-[#141413]"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <textarea
              rows={11}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              spellCheck={false}
              className={`mt-1 w-full rounded-md border bg-[#F7F7F5] p-3 font-mono text-[12px] leading-5 text-[#141413] outline-none focus:bg-white ${
                jsonSyntaxError
                  ? 'border-[#FECACA] focus:border-[#B91C1C]'
                  : 'border-[#E4E4E0] focus:border-[#18181B]'
              }`}
            />

            {jsonSyntaxError && (
              <p className="mt-1 font-mono text-[11px] text-[#B91C1C]">
                JSON Syntax Error: {jsonSyntaxError}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-md border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-2.5">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={resign}
                onChange={(e) => setResign(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#E4E4E0] accent-[#18181B]"
              />
              <span className="text-xs font-medium text-[#141413]">
                Re-sign payload with endpoint secret
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#8A8A83]">
              {endpoint?.signatureHeader || 'x-hookbench-signature'}
            </span>
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7F7F5]"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={sending || Boolean(jsonSyntaxError)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#18181B] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              {sending ? 'Sending...' : 'Send Replay'}
            </button>
          </div>

          {resultAttempt && (
            <div className="rounded-md border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5C57]">
                  Delivery Response
                </span>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    mono
                    tone={resolveHttpStatusTone(
                      resultAttempt.responseStatus,
                      resultAttempt.outcome
                    )}
                    label={
                      resultAttempt.responseStatus
                        ? `${resultAttempt.responseStatus} ${resultAttempt.outcome}`
                        : resultAttempt.outcome
                    }
                  />
                  <span className="font-mono text-[11px] text-[#5C5C57] tabular-nums">
                    {resultAttempt.latencyMs} ms
                  </span>
                </div>
              </div>

              {resultAttempt.errorMessage && (
                <div className="rounded border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 font-mono text-[11px] text-[#B91C1C]">
                  {resultAttempt.errorMessage}
                </div>
              )}

              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8A8A83]">
                  Response Body
                </div>
                <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded border border-[#E4E4E0] bg-white p-2.5 font-mono text-[11px] text-[#141413]">
                  {resultAttempt.responseBody || '(empty response)'}
                </pre>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
