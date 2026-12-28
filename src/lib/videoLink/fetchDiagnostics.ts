/**
 * Browser CSP violation tracker and honest fetch error classifier.
 * Distinguishes Content-Security-Policy blocks, remote CORS blocks, offline state,
 * abort cancellations, and general network failures for Video Link Studio & Media Import.
 */

export type FetchErrorKind = 'aborted' | 'csp' | 'cors' | 'offline' | 'network';

export interface ClassifiedFetchError {
  kind: FetchErrorKind;
  message: string;
  recoverable: boolean;
}

interface RecordedCspViolation {
  blockedURI: string;
  effectiveDirective: string;
  timestamp: number;
}

const VIOLATION_TTL_MS = 5000;
const recentViolations: RecordedCspViolation[] = [];
let listenerAttached = false;

function pruneExpiredViolations(now: number): void {
  while (recentViolations.length > 0 && now - recentViolations[0].timestamp > VIOLATION_TTL_MS) {
    recentViolations.shift();
  }
}

export function ensureCspViolationTracker(): void {
  if (listenerAttached || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return;
  }
  listenerAttached = true;
  window.addEventListener('securitypolicyviolation', (ev: Event) => {
    const cspEv = ev as SecurityPolicyViolationEvent;
    const now = Date.now();
    pruneExpiredViolations(now);
    recentViolations.push({
      blockedURI: String(cspEv.blockedURI || ''),
      effectiveDirective: String(cspEv.effectiveDirective || cspEv.violatedDirective || ''),
      timestamp: now,
    });
    if (recentViolations.length > 20) {
      recentViolations.shift();
    }
  });
}

function matchesTargetUrl(blockedURI: string, targetUrl: string): boolean {
  if (!blockedURI) return false;
  if (blockedURI === targetUrl) return true;
  try {
    const targetParsed = new URL(targetUrl);
    if (blockedURI === targetParsed.origin || blockedURI === targetParsed.hostname) {
      return true;
    }
    const blockedParsed = new URL(blockedURI);
    return blockedParsed.origin === targetParsed.origin;
  } catch {
    return blockedURI.includes(targetUrl) || targetUrl.includes(blockedURI);
  }
}

function hasRecentCspViolationFor(targetUrl: string): RecordedCspViolation | null {
  const now = Date.now();
  pruneExpiredViolations(now);
  for (let i = recentViolations.length - 1; i >= 0; i--) {
    const v = recentViolations[i];
    const isConnectDirective =
      !v.effectiveDirective ||
      v.effectiveDirective.startsWith('connect-src') ||
      v.effectiveDirective.startsWith('default-src');
    if (isConnectDirective && matchesTargetUrl(v.blockedURI, targetUrl)) {
      return v;
    }
  }
  return null;
}

/**
 * Classify a browser `fetch()` failure into an accurate, user-facing explanation.
 */
export function classifyBrowserFetchError(
  err: unknown,
  targetUrl: string,
  contextLabel = 'this URL',
): ClassifiedFetchError {
  ensureCspViolationTracker();

  if (err instanceof Error && err.name === 'AbortError') {
    return {
      kind: 'aborted',
      message: 'Download cancelled',
      recoverable: false,
    };
  }

  const cspHit = hasRecentCspViolationFor(targetUrl);
  if (cspHit) {
    return {
      kind: 'csp',
      message: `Blocked by browser Content Security Policy (${cspHit.effectiveDirective || 'connect-src'}) when accessing ${contextLabel}. Use Tab Audio Capture or pick a local file instead.`,
      recoverable: true,
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      kind: 'offline',
      message: `You appear to be offline, so ${contextLabel} could not be fetched. Reconnect to the internet or pick a local file instead.`,
      recoverable: true,
    };
  }

  if (err instanceof TypeError) {
    return {
      kind: 'cors',
      message: `Could not fetch ${contextLabel} directly from your browser — likely CORS blocked by the remote server or unreachable. Use Strategy C (Tab Audio Capture) or pick a local file instead.`,
      recoverable: true,
    };
  }

  const fallbackMsg = err instanceof Error && err.message ? err.message : `Network error while fetching ${contextLabel}.`;
  return {
    kind: 'network',
    message: `${fallbackMsg} You can fall back to Tab Audio Capture or pick a local file.`,
    recoverable: true,
  };
}

/** Test-only helper to simulate a recorded CSP violation. */
export function recordCspViolationForTest(blockedURI: string, effectiveDirective = 'connect-src'): void {
  recentViolations.push({
    blockedURI,
    effectiveDirective,
    timestamp: Date.now(),
  });
}

/** Test-only helper to clear recorded CSP violations. */
export function clearCspViolationsForTest(): void {
  recentViolations.length = 0;
}
