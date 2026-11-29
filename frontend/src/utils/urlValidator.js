/**
 * Validates external URLs for safe rendering in Markdown links.
 * Blocks javascript:, data:, vbscript:, file:, and malformed URLs.
 */
export function isSafeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return false;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }

  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeHref(rawUrl) {
  return isSafeExternalUrl(rawUrl) ? rawUrl.trim() : '#';
}
