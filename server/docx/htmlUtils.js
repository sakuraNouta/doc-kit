const ENTITY_MAP = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function normalizeText(value) {
  return decodeHtmlEntities(String(value || ""))
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTags(value) {
  return normalizeText(String(value || "").replace(/<[^>]+>/g, " "));
}

export function decodeHtmlEntities(value) {
  return String(value || "").replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_match, entity) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    }
    return ENTITY_MAP[entity] || `&${entity};`;
  });
}

export function firstMatchText(html, patterns) {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    const value = match ? stripTags(match[1]) : "";
    if (value) {
      return value;
    }
  }
  return "";
}

export function firstMatchAttr(html, patterns) {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    const value = match ? normalizeText(match[1]) : "";
    if (value) {
      return value;
    }
  }
  return "";
}

export function readAttributes(tagSource) {
  const attrs = {};
  const attrPattern = /([:@\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  for (const match of tagSource.matchAll(attrPattern)) {
    attrs[match[1].toLowerCase()] = decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attrs;
}

export function absolutizeProtocolUrl(value) {
  const normalized = normalizeText(value);
  if (normalized.startsWith("//")) {
    return `https:${normalized}`;
  }
  if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
    return normalized;
  }
  return "";
}
