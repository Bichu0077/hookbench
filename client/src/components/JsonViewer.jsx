import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Code2, Copy, ListTree } from 'lucide-react';

function renderPrimitive(value) {
  if (value === null) {
    return <span className="text-[#8A8A83]">null</span>;
  }
  if (typeof value === 'string') {
    return <span className="text-[#15803D]">"{value}"</span>;
  }
  if (typeof value === 'number') {
    return <span className="text-[#B45309] tabular-nums">{String(value)}</span>;
  }
  if (typeof value === 'boolean') {
    return <span className="text-[#1D4ED8]">{String(value)}</span>;
  }
  return <span className="text-[#141413]">{String(value)}</span>;
}

function JsonNode({ name, value, depth, defaultExpandedDepth }) {
  const isArray = Array.isArray(value);
  const isObject = value !== null && typeof value === 'object';
  const [expanded, setExpanded] = useState(depth < defaultExpandedDepth);

  if (!isObject) {
    return (
      <div className="flex items-start py-0.5 leading-5">
        {name !== undefined && (
          <span className="mr-1.5 shrink-0 text-[#141413]">
            "{name}"<span className="text-[#8A8A83]">:</span>
          </span>
        )}
        <span className="break-all">{renderPrimitive(value)}</span>
      </div>
    );
  }

  const entries = isArray
    ? value.map((item, idx) => [idx, item])
    : Object.entries(value);
  const openBracket = isArray ? '[' : '{';
  const closeBracket = isArray ? ']' : '}';

  if (entries.length === 0) {
    return (
      <div className="py-0.5 leading-5">
        {name !== undefined && (
          <span className="mr-1.5 text-[#141413]">
            "{name}"<span className="text-[#8A8A83]">:</span>
          </span>
        )}
        <span className="text-[#5C5C57]">
          {openBracket}
          {closeBracket}
        </span>
      </div>
    );
  }

  return (
    <div className="leading-5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="group -ml-4 inline-flex items-center rounded px-0.5 py-0.5 text-left hover:bg-[#F1F1EE]"
      >
        {expanded ? (
          <ChevronDown className="mr-0.5 h-3.5 w-3.5 text-[#8A8A83]" strokeWidth={1.75} />
        ) : (
          <ChevronRight className="mr-0.5 h-3.5 w-3.5 text-[#8A8A83]" strokeWidth={1.75} />
        )}
        {name !== undefined && (
          <span className="mr-1.5 text-[#141413]">
            "{name}"<span className="text-[#8A8A83]">:</span>
          </span>
        )}
        <span className="text-[#5C5C57]">{openBracket}</span>
        {!expanded && (
          <span className="mx-1 text-[11px] text-[#8A8A83] tabular-nums">
            {entries.length} {isArray ? (entries.length === 1 ? 'item' : 'items') : entries.length === 1 ? 'key' : 'keys'}
          </span>
        )}
        {!expanded && <span className="text-[#5C5C57]">{closeBracket}</span>}
      </button>

      {expanded && (
        <div className="ml-3 border-l border-[#E4E4E0] pl-3">
          {entries.map(([key, childValue]) => (
            <JsonNode
              key={String(key)}
              name={isArray ? undefined : String(key)}
              value={childValue}
              depth={depth + 1}
              defaultExpandedDepth={defaultExpandedDepth}
            />
          ))}
        </div>
      )}

      {expanded && <div className="text-[#5C5C57]">{closeBracket}</div>}
    </div>
  );
}

export function JsonViewer({ parsedBody, rawBody }) {
  const [viewMode, setViewMode] = useState(parsedBody !== null && parsedBody !== undefined ? 'tree' : 'raw');
  const [expandGeneration, setExpandGeneration] = useState(0);
  const [defaultDepth, setDefaultDepth] = useState(4);
  const [copied, setCopied] = useState(false);

  const hasParsed = parsedBody !== null && parsedBody !== undefined;
  const formattedRaw = hasParsed ? JSON.stringify(parsedBody, null, 2) : rawBody || '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(viewMode === 'raw' ? rawBody || formattedRaw : formattedRaw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleExpandAll = () => {
    setDefaultDepth(20);
    setExpandGeneration((g) => g + 1);
  };

  const handleCollapseAll = () => {
    setDefaultDepth(1);
    setExpandGeneration((g) => g + 1);
  };

  return (
    <div className="overflow-hidden rounded-md border border-[#E4E4E0] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E0] bg-[#F1F1EE] px-3 py-1.5">
        <div className="flex items-center gap-1">
          {hasParsed && (
            <>
              <button
                type="button"
                onClick={() => setViewMode('tree')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  viewMode === 'tree'
                    ? 'bg-white text-[#141413] shadow-[0_0_0_1px_#E4E4E0]'
                    : 'text-[#5C5C57] hover:text-[#141413]'
                }`}
              >
                <ListTree className="h-3.5 w-3.5" strokeWidth={1.75} />
                Tree
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  viewMode === 'raw'
                    ? 'bg-white text-[#141413] shadow-[0_0_0_1px_#E4E4E0]'
                    : 'text-[#5C5C57] hover:text-[#141413]'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Raw
              </button>
            </>
          )}
          {!hasParsed && (
            <span className="font-mono text-[11px] text-[#5C5C57]">Raw Payload</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasParsed && viewMode === 'tree' && (
            <>
              <button
                type="button"
                onClick={handleExpandAll}
                className="rounded px-2 py-1 text-[11px] font-medium text-[#5C5C57] hover:bg-white hover:text-[#141413]"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={handleCollapseAll}
                className="rounded px-2 py-1 text-[11px] font-medium text-[#5C5C57] hover:bg-white hover:text-[#141413]"
              >
                Collapse
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded border border-[#E4E4E0] bg-white px-2 py-1 text-[11px] font-medium text-[#141413] hover:bg-[#F7F7F5]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#15803D]" strokeWidth={1.75} />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#5C5C57]" strokeWidth={1.75} />
                Copy JSON
              </>
            )}
          </button>
        </div>
      </div>

      <div className="max-h-[540px] overflow-auto p-3.5 font-mono text-[12px]">
        {viewMode === 'tree' && hasParsed ? (
          <div key={expandGeneration} className="pl-4">
            <JsonNode
              value={parsedBody}
              depth={0}
              defaultExpandedDepth={defaultDepth}
            />
          </div>
        ) : (
          <pre className="whitespace-pre-wrap break-all leading-5 text-[#141413]">
            {rawBody || formattedRaw || '(empty body)'}
          </pre>
        )}
      </div>
    </div>
  );
}
