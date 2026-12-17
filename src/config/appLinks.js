/* ============================================================
   appLinks.js — Configurable Cross-Link Isolation Helper
   Allows Web Profil and SIA to run unified today, or separated
   with zero exposed backlinks when deployed on isolated domains.
   ============================================================ */

export function isStandaloneSiaMode() {
  return String(import.meta.env?.VITE_SIA_STANDALONE ?? 'true').toLowerCase() !== 'false';
}

export function sanitizeExternalPortalUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

export function getPublicPortalHref(fallbackPath = '/?view=public') {
  const externalUrl = sanitizeExternalPortalUrl(import.meta.env?.VITE_PUBLIC_PORTAL_URL);
  if (externalUrl) {
    return { isExternal: true, href: externalUrl, hasLink: true };
  }
  if (isStandaloneSiaMode()) {
    return { isExternal: false, href: '', hasLink: false };
  }
  return { isExternal: false, href: fallbackPath, hasLink: true };
}
