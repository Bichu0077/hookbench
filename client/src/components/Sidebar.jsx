import { useState } from 'react';
import {
  Check,
  Copy,
  Pause,
  Play,
  Plus,
  Settings,
  Terminal,
  Trash2,
} from 'lucide-react';
import { getPublicIngestOrigin } from '../api/client.js';

function getSamplePayloadString(providerPreset) {
  switch (providerPreset) {
    case 'stripe':
      return JSON.stringify({
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_test_101', amount: 4900, currency: 'usd' } },
      });
    case 'razorpay':
      return JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_test_101', amount: 149900, currency: 'INR' } } },
      });
    case 'github':
      return JSON.stringify({
        ref: 'refs/heads/main',
        repository: { full_name: 'acme/api' },
        pusher: { name: 'dev-bot' },
      });
    default:
      return JSON.stringify({
        type: 'webhook.test',
        data: { ok: true, amount: 100 },
      });
  }
}

async function computeWebHmacSha256Hex(secret, message) {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoder = new TextEncoder();
    const key = await window.crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuffer = await window.crypto.subtle.sign('HMAC', key, encoder.encode(message));
    return Array.from(new Uint8Array(sigBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

export function Sidebar({
  endpoints,
  selectedEndpointId,
  onSelectEndpoint,
  onNewEndpoint,
  onEditEndpoint,
  onToggleStatus,
  onDeleteEndpoint,
}) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const activeEndpoint = endpoints.find((ep) => ep.id === selectedEndpointId) || null;
  const ingestOrigin = getPublicIngestOrigin();
  const ingestUrl = activeEndpoint ? `${ingestOrigin}/ingest/${activeEndpoint.slug}` : '';

  const handleCopyUrl = async () => {
    if (!ingestUrl) return;
    try {
      await navigator.clipboard.writeText(ingestUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCopyCurl = async () => {
    if (!activeEndpoint) return;
    const body = getSamplePayloadString(activeEndpoint.providerPreset);
    const sigHeader = activeEndpoint.signatureHeader || 'x-hookbench-signature';
    const extraHeader =
      activeEndpoint.providerPreset === 'github' ? ' -H "x-github-event: push"' : '';

    let sigPart = '';
    if (activeEndpoint.requireSignature && activeEndpoint.signingSecret) {
      const hex = await computeWebHmacSha256Hex(activeEndpoint.signingSecret, body);
      if (hex) {
        sigPart = ` -H "${sigHeader}: sha256=${hex}"`;
      }
    }

    const escapedBody = body.replace(/'/g, "'\\''");
    const cmd = `curl -i -X POST "${ingestUrl}" -H "Content-Type: application/json"${extraHeader}${sigPart} -d '${escapedBody}'`;

    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <aside className="flex h-full w-full flex-col border-r border-[#E4E4E0] bg-white md:w-[248px] md:shrink-0">
      <div className="flex items-center justify-between border-b border-[#E4E4E0] px-3.5 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5C57]">
          Endpoints ({endpoints.length})
        </span>
        <button
          type="button"
          onClick={onNewEndpoint}
          className="inline-flex items-center gap-1 rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 py-0.5 text-[11px] font-medium text-[#141413] hover:bg-[#F1F1EE]"
        >
          <Plus className="h-3 w-3" strokeWidth={1.75} />
          New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {endpoints.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#E4E4E0] p-4 text-center">
            <p className="text-xs text-[#5C5C57]">No endpoints configured.</p>
            <button
              type="button"
              onClick={onNewEndpoint}
              className="mt-2.5 rounded-md bg-[#18181B] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#27272A]"
            >
              Create Endpoint
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            {endpoints.map((ep) => {
              const selected = ep.id === selectedEndpointId;
              const isActive = ep.status === 'active';
              const drifted = ep.stats?.driftedCount || 0;
              const invalid = ep.stats?.invalidSigCount || 0;
              const total = ep.stats?.totalEvents || 0;

              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    onSelectEndpoint(ep.id);
                  }}
                  className={`w-full rounded-md border px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'border-[#E4E4E0] bg-[#F1F1EE]'
                      : 'border-transparent bg-white hover:bg-[#F7F7F5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          isActive ? 'bg-[#15803D]' : 'bg-[#8A8A83]'
                        }`}
                        title={isActive ? 'Active' : 'Paused'}
                      />
                      <span className="truncate text-xs font-medium text-[#141413]">
                        {ep.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[#5C5C57] tabular-nums">
                      {total}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between pl-3.5">
                    <span className="font-mono text-[10px] uppercase tracking-wide text-[#8A8A83]">
                      {ep.providerPreset}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {drifted > 0 && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#FDE68A] bg-[#FFFBEB] px-1 py-0.5 text-[10px] font-medium text-[#B45309] tabular-nums">
                          {drifted} drift
                        </span>
                      )}
                      {invalid > 0 && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-1 py-0.5 text-[10px] font-medium text-[#B91C1C] tabular-nums">
                          {invalid} sig
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {activeEndpoint && (
        <div className="border-t border-[#E4E4E0] bg-[#F7F7F5] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5C57]">
              Ingest URL
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onToggleStatus(activeEndpoint)}
                title={activeEndpoint.status === 'active' ? 'Pause endpoint' : 'Resume endpoint'}
                className="rounded border border-[#E4E4E0] bg-white p-1 text-[#5C5C57] hover:bg-[#F1F1EE] hover:text-[#141413]"
              >
                {activeEndpoint.status === 'active' ? (
                  <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Play className="h-3.5 w-3.5 text-[#15803D]" strokeWidth={1.75} />
                )}
              </button>
              <button
                type="button"
                onClick={() => onEditEndpoint(activeEndpoint)}
                title="Endpoint settings"
                className="rounded border border-[#E4E4E0] bg-white p-1 text-[#5C5C57] hover:bg-[#F1F1EE] hover:text-[#141413]"
              >
                <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  title="Delete endpoint"
                  className="rounded border border-[#E4E4E0] bg-white p-1 text-[#5C5C57] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    onDeleteEndpoint(activeEndpoint.id);
                  }}
                  className="rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]"
                >
                  Confirm
                </button>
              )}
            </div>
          </div>

          <div className="mt-2 rounded border border-[#E4E4E0] bg-white px-2 py-1.5 font-mono text-[11px] text-[#141413]">
            <div className="truncate" title={ingestUrl}>
              POST /ingest/{activeEndpoint.slug}
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center justify-center gap-1 rounded border border-[#E4E4E0] bg-white px-2 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#F1F1EE]"
            >
              {copiedUrl ? (
                <>
                  <Check className="h-3 w-3 text-[#15803D]" strokeWidth={1.75} />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 text-[#5C5C57]" strokeWidth={1.75} />
                  Copy URL
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleCopyCurl}
              className="inline-flex items-center justify-center gap-1 rounded border border-[#E4E4E0] bg-white px-2 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#F1F1EE]"
            >
              {copiedCurl ? (
                <>
                  <Check className="h-3 w-3 text-[#15803D]" strokeWidth={1.75} />
                  Signed curl
                </>
              ) : (
                <>
                  <Terminal className="h-3 w-3 text-[#5C5C57]" strokeWidth={1.75} />
                  Copy curl
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
