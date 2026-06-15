const META_PREFIX = "DOC_KIT_META ";
const UNSAFE_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g;

export function parseDocKitMeta(stdout) {
  const lines = String(stdout || "").split(/\r?\n/);

  for (const line of lines.reverse()) {
    if (!line.startsWith(META_PREFIX)) {
      continue;
    }

    try {
      return JSON.parse(line.slice(META_PREFIX.length));
    } catch {
      return {};
    }
  }

  return {};
}

export function sanitizeFilenameBase(value) {
  return String(value || "")
    .replace(UNSAFE_FILENAME_CHARS, "_")
    .replace(/\s+/g, " ")
    .replace(/[._ ]+$/g, "")
    .trim()
    .slice(0, 80);
}

export function buildDocxFilename(title, fallbackFilename) {
  const base = sanitizeFilenameBase(title);
  return base ? `${base}.docx` : fallbackFilename;
}

export function encodeContentDispositionFilename(filename) {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "_");
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
