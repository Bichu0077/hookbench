import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, X } from 'lucide-react';

const PRESET_HEADER_DEFAULTS = {
  stripe: 'x-hookbench-signature',
  github: 'x-hub-signature-256',
  razorpay: 'x-hookbench-signature',
  custom: 'x-hookbench-signature',
};

export function EndpointModal({ isOpen, endpoint, onClose, onSave }) {
  const isEditing = Boolean(endpoint);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [providerPreset, setProviderPreset] = useState('custom');
  const [targetUrl, setTargetUrl] = useState('');
  const [signatureHeader, setSignatureHeader] = useState('x-hookbench-signature');
  const [requireSignature, setRequireSignature] = useState(true);
  const [status, setStatus] = useState('active');
  const [regenerateSecret, setRegenerateSecret] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setRegenerateSecret(false);
    setCopiedSecret(false);
    if (endpoint) {
      setName(endpoint.name || '');
      setDescription(endpoint.description || '');
      setProviderPreset(endpoint.providerPreset || 'custom');
      setTargetUrl(endpoint.targetUrl || '');
      setSignatureHeader(endpoint.signatureHeader || 'x-hookbench-signature');
      setRequireSignature(endpoint.requireSignature !== false);
      setStatus(endpoint.status || 'active');
    } else {
      setName('');
      setDescription('');
      setProviderPreset('stripe');
      setTargetUrl('/api/mock-targets/healthy');
      setSignatureHeader('x-hookbench-signature');
      setRequireSignature(true);
      setStatus('active');
    }
  }, [isOpen, endpoint]);

  if (!isOpen) return null;

  const handlePresetChange = (nextPreset) => {
    setProviderPreset(nextPreset);
    if (!isEditing) {
      setSignatureHeader(PRESET_HEADER_DEFAULTS[nextPreset] || 'x-hookbench-signature');
    }
  };

  const handleCopySecret = async () => {
    if (!endpoint?.signingSecret) return;
    try {
      await navigator.clipboard.writeText(endpoint.signingSecret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        providerPreset,
        targetUrl: targetUrl.trim(),
        signatureHeader: signatureHeader.trim().toLowerCase() || 'x-hookbench-signature',
        requireSignature,
      };
      if (isEditing) {
        payload.status = status;
        if (regenerateSecret) payload.regenerateSecret = true;
      }
      await onSave(payload, endpoint?.id || null);
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to save endpoint');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/40 p-4">
      <div className="w-full max-w-lg rounded-lg border border-[#E4E4E0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E4E4E0] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#141413]">
            {isEditing ? 'Endpoint Settings' : 'Create Webhook Endpoint'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#5C5C57] hover:bg-[#F1F1EE] hover:text-[#141413]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#141413]">Endpoint Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Stripe Billing Webhooks"
              className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs text-[#141413] outline-none focus:border-[#18181B]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141413]">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note about source service or environment"
              className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs text-[#141413] outline-none focus:border-[#18181B]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#141413]">Provider Preset</label>
              <select
                value={providerPreset}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1.5 text-xs text-[#141413] outline-none focus:border-[#18181B]"
              >
                <option value="stripe">Stripe</option>
                <option value="razorpay">Razorpay</option>
                <option value="github">GitHub</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#141413]">Signature Header</label>
              <input
                type="text"
                value={signatureHeader}
                onChange={(e) => setSignatureHeader(e.target.value)}
                placeholder="x-hookbench-signature"
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 font-mono text-xs text-[#141413] outline-none focus:border-[#18181B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141413]">Default Replay Target URL</label>
            <input
              type="text"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="/api/mock-targets/healthy or https://api.example.com/webhooks"
              className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 font-mono text-xs text-[#141413] outline-none focus:border-[#18181B]"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[
                { label: 'Healthy 200', url: '/api/mock-targets/healthy' },
                { label: 'Slow 200', url: '/api/mock-targets/slow' },
                { label: 'Flaky 500/200', url: '/api/mock-targets/flaky' },
                { label: 'Rate-Limited 429', url: '/api/mock-targets/rate-limited' },
              ].map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => setTargetUrl(item.url)}
                  className="rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 py-0.5 text-[11px] text-[#5C5C57] hover:bg-[#F1F1EE] hover:text-[#141413]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#141413]">
              <input
                type="checkbox"
                checked={requireSignature}
                onChange={(e) => setRequireSignature(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#E4E4E0] accent-[#18181B]"
              />
              <span>Enforce HMAC-SHA256 signature verification</span>
            </label>

            {isEditing && (
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="rounded border border-[#E4E4E0] bg-white px-2 py-1 text-xs text-[#141413] outline-none"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            )}
          </div>

          {isEditing && endpoint?.signingSecret && (
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-[#141413]">Signing Secret</label>
                <button
                  type="button"
                  onClick={() => setRegenerateSecret((v) => !v)}
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    regenerateSecret ? 'text-[#B45309]' : 'text-[#5C5C57] hover:text-[#141413]'
                  }`}
                >
                  <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                  {regenerateSecret ? 'Will rotate on save' : 'Rotate secret'}
                </button>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={endpoint.signingSecret}
                  className="w-full rounded-md border border-[#E4E4E0] bg-[#F1F1EE] px-3 py-1.5 font-mono text-[11px] text-[#5C5C57]"
                />
                <button
                  type="button"
                  onClick={handleCopySecret}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7F7F5]"
                >
                  {copiedSecret ? (
                    <Check className="h-3.5 w-3.5 text-[#15803D]" strokeWidth={1.75} />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#5C5C57]" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E4E4E0] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7F7F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-[#18181B] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-60"
            >
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Endpoint'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
