// Small fuzzy matcher for the command palette and list filter.

/** Lower-cases and strips diacritics so "fuhrer" finds "Führerschein". */
export function fold(text) {
  return (text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function scoreToken(token, hay) {
  const at = hay.indexOf(token);
  if (at !== -1) {
    const wordStart = at === 0 || /[^a-z0-9]/.test(hay[at - 1]);
    return 100 + (wordStart ? 40 : 0) + (at === 0 ? 20 : 0) - Math.min(at, 30) * 0.5;
  }
  // Fall back to an in-order character match ("frsch" → "Führerschein"), scored by tightness.
  if (token.length < 3) return -1;
  let pos = -1;
  let first = -1;
  for (const ch of token) {
    pos = hay.indexOf(ch, pos + 1);
    if (pos === -1) return -1;
    if (first === -1) first = pos;
  }
  const spread = pos - first + 1;
  if (spread > token.length * 3) return -1;
  return 40 - (spread - token.length) * 4;
}

/**
 * Scores how well every whitespace-separated token of `query` is found in the folded fields.
 * `fields` is a list of [foldedText, weight]. Returns -1 when any token is missing.
 */
export function fuzzyScore(query, fields) {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return 0;
  let total = 0;
  for (const token of tokens) {
    let best = -1;
    for (const [text, weight] of fields) {
      if (!text) continue;
      const s = scoreToken(token, text);
      if (s > 0 && s * weight > best) best = s * weight;
    }
    if (best < 0) return -1;
    total += best;
  }
  return total;
}

/** Ranks entries (as enriched by the store) for a query; best first. */
export function searchEntries(entries, query, limit = 50) {
  const scored = [];
  for (const entry of entries) {
    const score = fuzzyScore(query, entry.searchFields);
    if (score >= 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score || b.entry.start - a.entry.start);
  return scored.slice(0, limit).map((s) => s.entry);
}
