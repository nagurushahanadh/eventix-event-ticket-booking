const OMDB_BASE_URL = "https://www.omdbapi.com/";

function resolveOmdbApiKey() {
  const raw = process.env.OMDB_API_KEY?.trim();
  if (!raw) return "";

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      return parsed.searchParams.get("apikey")?.trim() || "";
    } catch {
      return "";
    }
  }

  if (raw.toLowerCase().includes("apikey=")) {
    const match = raw.match(/apikey=([^&\s]+)/i);
    return match ? match[1].trim() : "";
  }

  return raw;
}

function hasOmdbCredentials() {
  return Boolean(resolveOmdbApiKey());
}

function sanitizeErrorMessage(message) {
  return String(message || "OMDb request failed").replace(
    /apikey=[^&\s]+/gi,
    "apikey=[REDACTED]"
  );
}

async function omdbRequest(params) {
  const apiKey = resolveOmdbApiKey();
  if (!apiKey) {
    throw new Error("OMDB_API_KEY is not configured in backend/.env.");
  }

  const url = new URL(OMDB_BASE_URL);
  url.searchParams.set("apikey", apiKey);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err.message));
  }

  if (!response.ok) {
    throw new Error(`OMDb API responded with HTTP ${response.status}`);
  }

  return response.json();
}

function matchesLanguage(details, expectedLanguage) {
  if (!expectedLanguage || !details?.Language || details.Language === "N/A") {
    return true;
  }
  return details.Language.toLowerCase().includes(
    expectedLanguage.toLowerCase()
  );
}

function parseRuntimeMinutes(runtimeStr) {
  if (!runtimeStr || runtimeStr === "N/A") return null;
  const match = String(runtimeStr).match(/(\d+)/);
  if (!match) return null;
  const mins = Number(match[1]);
  return Number.isFinite(mins) && mins > 0 ? mins : null;
}

function parseReleaseDate(releasedStr, yearStr) {
  if (releasedStr && releasedStr !== "N/A") {
    const parsed = new Date(`${releasedStr} UTC`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  const yearMatch = String(yearStr || "").match(/(\d{4})/);
  if (yearMatch) {
    return new Date(`${yearMatch[1]}-01-01T00:00:00Z`);
  }

  return null;
}

function parseRating(ratingStr) {
  if (!ratingStr || ratingStr === "N/A") return null;
  const parsed = Number(ratingStr);
  return Number.isFinite(parsed) && parsed > 0
    ? Number(parsed.toFixed(1))
    : null;
}

function parsePosterUrl(posterStr) {
  if (!posterStr || posterStr === "N/A") return null;
  if (!/^https?:\/\//i.test(posterStr)) return null;
  return posterStr;
}

async function fetchByTitleQueries(spec) {
  const queries = Array.from(
    new Set([spec.title, spec.searchTitle, ...(spec.omdbQueries || [])].filter(Boolean))
  );

  for (const query of queries) {
    const exact = await omdbRequest({
      t: query,
      y: spec.year,
      type: "movie",
      plot: "full",
    });

    if (exact?.Response === "True" && matchesLanguage(exact, spec.language)) {
      return exact;
    }
  }

  // Fallback to search endpoint when exact title/year match misses
  for (const query of queries) {
    const search = await omdbRequest({
      s: query,
      y: spec.year,
      type: "movie",
    });

    const candidates = Array.isArray(search?.Search) ? search.Search : [];
    for (const candidate of candidates.slice(0, 5)) {
      if (!candidate?.imdbID) continue;
      const details = await omdbRequest({
        i: candidate.imdbID,
        plot: "full",
      });
      if (details?.Response === "True" && matchesLanguage(details, spec.language)) {
        return details;
      }
    }

    // Retry search without year filter if year differed slightly (e.g. festival/re-release)
    const broadSearch = await omdbRequest({
      s: query,
      type: "movie",
    });

    const broadCandidates = Array.isArray(broadSearch?.Search)
      ? broadSearch.Search
      : [];
    for (const candidate of broadCandidates.slice(0, 5)) {
      if (!candidate?.imdbID) continue;
      const candidateYear = Number(String(candidate.Year || "").slice(0, 4));
      if (spec.year && candidateYear && Math.abs(candidateYear - spec.year) > 1) {
        continue;
      }
      const details = await omdbRequest({
        i: candidate.imdbID,
        plot: "full",
      });
      if (details?.Response === "True" && matchesLanguage(details, spec.language)) {
        return details;
      }
    }
  }

  return null;
}

async function fetchMovieFromOmdb(spec) {
  const details = await fetchByTitleQueries(spec);
  if (!details) return null;

  return {
    imdbId: details.imdbID || null,
    omdbTitle: details.Title || spec.title,
    title: spec.title,
    description:
      details.Plot && details.Plot !== "N/A" ? details.Plot.trim() : null,
    genre:
      details.Genre && details.Genre !== "N/A" ? details.Genre.trim() : null,
    duration: parseRuntimeMinutes(details.Runtime),
    releaseDate: parseReleaseDate(details.Released, details.Year || spec.year),
    rating: parseRating(details.imdbRating),
    posterUrl: parsePosterUrl(details.Poster),
    bannerUrl: null,
  };
}

module.exports = {
  hasOmdbCredentials,
  fetchMovieFromOmdb,
};
