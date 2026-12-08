/**
 * Allow only http(s) image URLs for public surfaces (TV standings, etc.).
 * Blocks javascript:, data:, and other unsafe schemes.
 */
export function sanitizePublicImageUrl(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const value = String(raw).trim();
  if (!value) return null;

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    // Disallow embedded credentials in the URL.
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
