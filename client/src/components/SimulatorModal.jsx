import { useEffect, useState } from 'react';
import { Play, X } from 'lucide-react';
import { StatusBadge, resolveDriftBadge, resolveSignatureBadge } from './StatusBadge.jsx';

const PRESET_OPTIONS = [
  {
    id: 'stripe_payment_succeeded',
    title: 'Stripe Payment Succeeded',
    desc: 'Valid HMAC-SHA256 signature, canonical payment_intent.succeeded schema.',
  },
  {
    id: 'stripe_payment_drifted',
    title: 'Stripe Payment (Schema Drift)',
    desc: 'Valid signature, mutates data.object.amount to string and adds tax_region.',
  },
  {
    id: 'razorpay_payment_captured',
    title: 'Razorpay Payment Captured',
    desc: 'Valid HMAC-SHA256 signature with INR UPI settlement payload.',
  },
  {
    id: 'github_push_bad_sig',
    title: 'GitHub Push (Bad Signature)',
    desc: 'Corrupted HMAC digest to verify invalid signature alerting.',
  },
  {
    id: 'custom_payload',
    title: 'Custom JSON Payload',
    desc: 'Author an arbitrary JSON payload and toggle signature validity.',
  },
];

const DEFAULT_CUSTOM_JSON = JSON.stringify(
  {
    type: 'invoice.finalized',
    data: {
      object: {
        id: 'in_custom_01',
        amount_due: 7500,
        currency: 'usd',
        paid: true,
      },
    },
  },
  null,
  2
);

export function SimulatorModal({ isOpen, endpoint, onClose, onSimulate }) {
  const [preset, setPreset] = useState('stripe_payment_succeeded');
  const [customJson, setCustomJson] = useState(DEFAULT_CUSTOM_JSON);
  const [customEventType, setCustomEventType] = useState('invoice.finalized');
  const [invalidSignature, setInvalidSignature] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setLastResult(null);
  }, [isOpen, endpoint?.id]);

  if (!isOpen || !endpoint) return null;

  let jsonError = '';
  let parsedCustom;
  if (preset === 'custom_payload') {
    try {
      parsedCustom = JSON.parse(customJson);
    } catch (err) {
      jsonError = err?.message || 'Invalid JSON';
    }
  }

  const handleFire = async (e) => {
    e.preventDefault();
    if (jsonError) return;

    setError('');
    setSubmitting(true);
    try {
      const body = { preset };
      if (preset === 'custom_payload') {
        body.customPayload = parsedCustom;
        body.customEventType = customEventType.trim() || undefined;
        body.invalidSignature = invalidSignature;
      }
      const res = await onSimulate(endpoint.id, body);
      setLastResult(res);
    } catch (err) {
      setError(err?.message || 'Simulation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const sigBadge = lastResult ? resolveSignatureBadge(lastResult.summary?.signatureStatus) : null;
  const driftBadge = lastResult
    ? resolveDriftBadge(lastResult.summary?.driftStatus, lastResult.summary?.driftCount)
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/40 p-4">
      <div className="w-full max-w-xl rounded-lg border border-[#E4E4E0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E4E4E0] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#141413]">Simulate Incoming Webhook</h2>
            <p className="mt-0.5 text-[11px] text-[#5C5C57]">
              Target endpoint: <span className="font-mono text-[#141413]">{endpoint.name}</span>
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

        <form onSubmit={handleFire} className="max-h-[80vh] overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#141413]">Scenario Preset</label>
            <div className="grid grid-cols-1 gap-2">
              {PRESET_OPTIONS.map((opt) => {
                const selected = preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreset(opt.id)}
                    className={`rounded-md border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-[#18181B] bg-[#F1F1EE]'
                        : 'border-[#E4E4E0] bg-white hover:bg-[#F7F7F5]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#141413]">{opt.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#5C5C57]">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {preset === 'custom_payload' && (
            <div className="space-y-3 rounded-md border border-[#E4E4E0] bg-[#F7F7F5] p-3.5">
              <div>
                <label className="block text-xs font-medium text-[#141413]">
                  Fallback Event Type Header
                </label>
                <input
                  type="text"
                  value={customEventType}
                  onChange={(e) => setCustomEventType(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#141413] outline-none focus:border-[#18181B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141413]">JSON Body</label>
                <textarea
                  rows={7}
                  value={customJson}
                  onChange={(e) => setCustomJson(e.target.value)}
                  spellCheck={false}
                  className={`mt-1 w-full rounded-md border bg-white p-2.5 font-mono text-[12px] text-[#141413] outline-none ${
                    jsonError ? 'border-[#B91C1C]' : 'border-[#E4E4E0] focus:border-[#18181B]'
                  }`}
                />
                {jsonError && (
                  <p className="mt-1 font-mono text-[11px] text-[#B91C1C]">{jsonError}</p>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#141413]">
                <input
                  type="checkbox"
                  checked={invalidSignature}
                  onChange={(e) => setInvalidSignature(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#E4E4E0] accent-[#18181B]"
                />
                <span>Send corrupted HMAC signature</span>
              </label>
            </div>
          )}

          {lastResult && sigBadge && driftBadge && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-2.5">
              <span className="font-mono text-xs font-medium text-[#141413]">
                202 Accepted ({lastResult.summary?.eventId})
              </span>
              <div className="flex items-center gap-1.5">
                <StatusBadge tone={sigBadge.tone} label={sigBadge.label} />
                <StatusBadge tone={driftBadge.tone} label={driftBadge.label} />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E4E4E0] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7F7F5]"
            >
              Done
            </button>
            <button
              type="submit"
              disabled={submitting || Boolean(jsonError) || endpoint.status === 'paused'}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#18181B] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
              {endpoint.status === 'paused'
                ? 'Endpoint Paused'
                : submitting
                ? 'Sending...'
                : 'Send Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
