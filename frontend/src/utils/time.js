const SKEW_STORAGE_KEY = "cineverse_tz_skew_ms";
const QUARTER_HOUR_MS = 15 * 60 * 1000;

/**
 * Normalizes TIMESTAMP WITHOUT TIME ZONE values returned by pg when the
 * database session timezone (e.g. GMT) differs from the Node process timezone
 * (e.g. Asia/Kolkata +05:30). When server-computed `remainingMs` is supplied,
 * that is used directly as the authoritative source of truth.
 */
export function calibrateDbSkewMs(hold, clientNowMs = Date.now()) {
  if (!hold?.createdAt) {
    return getStoredDbSkewMs() ?? 0;
  }

  const createdMs = Date.parse(hold.createdAt);
  if (Number.isNaN(createdMs)) {
    return getStoredDbSkewMs() ?? 0;
  }

  if (hold.status === "ACTIVE") {
    const rawSkew = clientNowMs - createdMs;
    const roundedSkew =
      Math.round(rawSkew / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;

    try {
      sessionStorage.setItem(SKEW_STORAGE_KEY, String(roundedSkew));
    } catch {
      // Ignore sessionStorage errors
    }

    return roundedSkew;
  }

  return getStoredDbSkewMs() ?? 0;
}

export function getStoredDbSkewMs() {
  try {
    const raw = sessionStorage.getItem(SKEW_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function getNormalizedHoldExpiryMs(hold, clientNowMs = Date.now()) {
  if (!hold || hold.status !== "ACTIVE") {
    return 0;
  }

  if (typeof hold.remainingMs === "number" && Number.isFinite(hold.remainingMs)) {
    calibrateDbSkewMs(hold, clientNowMs);
    return clientNowMs + Math.max(0, hold.remainingMs);
  }

  const expiresMs = Date.parse(hold.expiresAt);
  if (Number.isNaN(expiresMs)) {
    return 0;
  }

  const skewMs = calibrateDbSkewMs(hold, clientNowMs);
  let normalized = expiresMs + skewMs;

  const createdMs = Date.parse(hold.createdAt);
  if (!Number.isNaN(createdMs)) {
    const holdDurationMs = Math.max(0, expiresMs - createdMs);
    const maxValidExpiry = clientNowMs + holdDurationMs + 2000;
    if (normalized > maxValidExpiry) {
      normalized = maxValidExpiry;
    }
  }

  return normalized;
}

export function formatDbTimestamp(iso) {
  if (!iso) return "";
  const parsedMs = Date.parse(iso);
  if (Number.isNaN(parsedMs)) return "";

  const skewMs = getStoredDbSkewMs() ?? 0;
  return new Date(parsedMs + skewMs).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatCountdown(remainingMs) {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}
