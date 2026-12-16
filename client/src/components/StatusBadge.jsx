const TONES = {
  green: {
    pill: 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]',
    dot: 'bg-[#15803D]',
  },
  amber: {
    pill: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
    dot: 'bg-[#B45309]',
  },
  red: {
    pill: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
    dot: 'bg-[#B91C1C]',
  },
  blue: {
    pill: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
    dot: 'bg-[#1D4ED8]',
  },
  neutral: {
    pill: 'text-[#5C5C57] bg-[#F1F1EE] border-[#E4E4E0]',
    dot: 'bg-[#8A8A83]',
  },
};

export function resolveSignatureBadge(signatureStatus) {
  switch (signatureStatus) {
    case 'verified':
      return { tone: 'green', label: 'Verified' };
    case 'invalid':
      return { tone: 'red', label: 'Invalid Sig' };
    case 'missing':
      return { tone: 'amber', label: 'Missing Sig' };
    case 'not_configured':
      return { tone: 'neutral', label: 'Unchecked' };
    default:
      return { tone: 'neutral', label: signatureStatus || 'Unknown' };
  }
}

export function resolveDriftBadge(driftStatus, driftCount = 0) {
  switch (driftStatus) {
    case 'baseline':
      return { tone: 'blue', label: 'Baseline' };
    case 'clean':
      return { tone: 'neutral', label: 'Clean' };
    case 'drifted':
      return {
        tone: 'amber',
        label: driftCount > 0 ? `Drifted (${driftCount})` : 'Drifted',
      };
    case 'non_json':
      return { tone: 'neutral', label: 'Non-JSON' };
    default:
      return { tone: 'neutral', label: driftStatus || 'Unknown' };
  }
}

export function resolveHttpStatusTone(statusCode, outcome) {
  if (outcome === 'timeout' || outcome === 'network_error') return 'red';
  if (typeof statusCode !== 'number') return 'neutral';
  if (statusCode >= 200 && statusCode < 300) return 'green';
  if (statusCode >= 400 && statusCode < 500) return 'amber';
  if (statusCode >= 500) return 'red';
  return 'blue';
}

export function StatusBadge({ tone = 'neutral', label, mono = false, className = '' }) {
  const palette = TONES[tone] || TONES.neutral;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums ${
        mono ? 'font-mono' : ''
      } ${palette.pill} ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${palette.dot}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
