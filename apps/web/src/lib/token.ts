// Accepts a full link (...?t=TOKEN) or just the token, and returns the token.
export function extractToken(value: string): string {
  const v = value.trim();
  try {
    const t = new URL(v).searchParams.get('t');
    return t ?? v;
  } catch {
    return v;
  }
}