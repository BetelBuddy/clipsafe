/**
 * Browser-safe OpenRouter OAuth PKCE flow (https://openrouter.ai/auth).
 * Allows 1-click sign-in without a backend server or unsafe consumer session scraping.
 */

const PKCE_VERIFIER_STORAGE_KEY = 'clipsafe_openrouter_pkce_verifier';
export const OPENROUTER_AUTH_URL = 'https://openrouter.ai/auth';
export const OPENROUTER_EXCHANGE_URL = 'https://openrouter.ai/api/v1/auth/keys';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Generate a cryptographically random PKCE code_verifier (RFC 7636) */
export function generateCodeVerifier(byteLength = 48): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

/** Derive SHA-256 S256 code_challenge from code_verifier */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toBase64Url(new Uint8Array(digest));
}

/** Build the official OpenRouter OAuth PKCE authorization URL */
export function buildOpenRouterAuthUrl(callbackUrl: string, codeChallenge: string): string {
  const url = new URL(OPENROUTER_AUTH_URL);
  url.searchParams.set('callback_url', callbackUrl);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export function savePkceVerifier(verifier: string): void {
  try {
    sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, verifier);
  } catch {
    // sessionStorage unavailable
  }
}

export function loadPkceVerifier(): string | null {
  try {
    return sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearPkceVerifier(): void {
  try {
    sessionStorage.removeItem(PKCE_VERIFIER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Start the 1-click OpenRouter OAuth PKCE flow by redirecting to openrouter.ai/auth */
export async function startOpenRouterOAuth(callbackUrl?: string): Promise<string> {
  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  savePkceVerifier(verifier);

  const redirectUri = callbackUrl || `${window.location.origin}${window.location.pathname}`;
  const authUrl = buildOpenRouterAuthUrl(redirectUri, challenge);
  return authUrl;
}

/** Exchange the OAuth authorization code + PKCE verifier for a scoped OpenRouter API key */
export async function exchangeOpenRouterCode(
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const response = await fetchImpl(OPENROUTER_EXCHANGE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code,
      code_verifier: codeVerifier,
      code_challenge_method: 'S256',
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenRouter OAuth exchange failed (${response.status}): ${errText || response.statusText}`);
  }

  const data = (await response.json()) as { key?: string };
  if (!data.key) {
    throw new Error('OpenRouter OAuth response did not include an API key.');
  }

  return data.key;
}
