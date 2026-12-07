import { Fragment, type ReactNode } from "react";

interface MarkdownLiteProps {
  text: string;
  className?: string;
}

function renderInlineSpans(line: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith("**") && raw.endsWith("**") && raw.length > 4) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-iron-ink">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith("*") && raw.endsWith("*") && raw.length > 2) {
      tokens.push(
        <em key={`${keyPrefix}-em-${idx}`} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    } else if (raw.startsWith("`") && raw.endsWith("`") && raw.length > 2) {
      tokens.push(
        <span
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-vellum px-1 py-0.5 text-[13px] font-medium text-forest-ink"
        >
          {raw.slice(1, -1)}
        </span>
      );
    } else {
      tokens.push(raw);
    }
    idx += 1;
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex));
  }

  return tokens.length > 0 ? tokens : [line];
}

/**
 * Safely renders assistant Markdown subsets (paragraphs, bullet/numbered lists, bold, inline spans)
 * as pure React nodes with zero raw HTML injection and justified readable typography.
 */
export function MarkdownLite({ text, className = "" }: MarkdownLiteProps) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${blockKey}`}
          className="list-disc pl-4 space-y-1 text-justify leading-relaxed"
        >
          {items.map((item, idx) => (
            <li key={`ul-${blockKey}-${idx}`}>{renderInlineSpans(item, `ul-${blockKey}-${idx}`)}</li>
          ))}
        </ul>
      );
      blockKey += 1;
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${blockKey}`}
          className="list-decimal pl-4 space-y-1 text-justify leading-relaxed"
        >
          {items.map((item, idx) => (
            <li key={`ol-${blockKey}-${idx}`}>{renderInlineSpans(item, `ol-${blockKey}-${idx}`)}</li>
          ))}
        </ol>
      );
      blockKey += 1;
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }

    blocks.push(
      <p key={`p-${blockKey}`} className="text-justify leading-relaxed">
        {paraLines.map((line, idx) => (
          <Fragment key={`p-${blockKey}-${idx}`}>
            {idx > 0 && <br />}
            {renderInlineSpans(line, `p-${blockKey}-${idx}`)}
          </Fragment>
        ))}
      </p>
    );
    blockKey += 1;
  }

  return <div className={`space-y-1.5 ${className}`.trim()}>{blocks}</div>;
}
