import { Fragment } from "react";

// A deliberately small Markdown renderer for memory descriptions: paragraphs, headings, lists,
// quotes, **bold**, *italic*, `code` and links. It builds React elements directly, so nothing a
// description contains can ever be interpreted as HTML.

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/|mailto:)[^\s)]+\)|https?:\/\/[^\s<]+[^\s<.,;:!?)])/g;

function inline(text, keyPrefix) {
  return text.split(INLINE).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (i % 2 === 0) return <Fragment key={key}>{part}</Fragment>;
    if (part.startsWith("**")) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) return <code key={key}>{part.slice(1, -1)}</code>;
    if (part.startsWith("[")) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      return (
        <a key={key} href={m[2]} target="_blank" rel="noreferrer noopener">
          {m[1]}
        </a>
      );
    }
    if (part.startsWith("http")) {
      return (
        <a key={key} href={part} target="_blank" rel="noreferrer noopener">
          {part}
        </a>
      );
    }
    return <em key={key}>{part.slice(1, -1)}</em>;
  });
}

function lines(text, keyPrefix) {
  return text.split("\n").map((line, i, all) => (
    <Fragment key={`${keyPrefix}-l${i}`}>
      {inline(line, `${keyPrefix}-l${i}`)}
      {i < all.length - 1 && <br />}
    </Fragment>
  ));
}

export default function Markdown({ text, className = "" }) {
  if (!text) return null;
  const blocks = text.replace(/\r\n?/g, "\n").split(/\n{2,}/);

  return (
    <div className={`prose-memory ${className}`}>
      {blocks.map((block, b) => {
        const key = `b${b}`;
        const rows = block.split("\n");

        const heading = /^(#{1,3})\s+(.*)$/.exec(block);
        if (heading && rows.length === 1) {
          const Tag = `h${heading[1].length + 2}`;
          return <Tag key={key}>{inline(heading[2], key)}</Tag>;
        }
        if (rows.every((r) => /^\s*[-*]\s+/.test(r))) {
          return (
            <ul key={key}>
              {rows.map((r, i) => (
                <li key={i}>{inline(r.replace(/^\s*[-*]\s+/, ""), `${key}-${i}`)}</li>
              ))}
            </ul>
          );
        }
        if (rows.every((r) => /^\s*\d+[.)]\s+/.test(r))) {
          return (
            <ol key={key}>
              {rows.map((r, i) => (
                <li key={i}>{inline(r.replace(/^\s*\d+[.)]\s+/, ""), `${key}-${i}`)}</li>
              ))}
            </ol>
          );
        }
        if (rows.every((r) => r.startsWith(">"))) {
          return <blockquote key={key}>{lines(rows.map((r) => r.replace(/^>\s?/, "")).join("\n"), key)}</blockquote>;
        }
        return <p key={key}>{lines(block, key)}</p>;
      })}
    </div>
  );
}
