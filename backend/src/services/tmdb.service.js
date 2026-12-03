const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

const LANGUAGE_CODES = {
  Telugu: "te",
  Hindi: "hi",
  English: "en",
};

function hasTmdbCredentials() {
  return Boolean(
    (process.env.TMDB_ACCESS_TOKEN && process.env.TMDB_ACCESS_TOKEN.trim()) ||
      (process.env.TMDB_API_KEY && process.env.TMDB_API_KEY.trim())
  );
}

async function tmdbFetch(path, params = {}) {
  const token = process.env.TMDB_ACCESS_TOKEN?.trim();
  const apiKey = process.env.TMDB_API_KEY?.trim();

  if (!token && !apiKey) {
    throw new Error(
      "TMDB credentials missing. Set TMDB_ACCESS_TOKEN or TMDB_API_KEY in backend/.env."
    );
  }

  const url = new URL(`${TMDB_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const headers = {
    Accept: "application/json",
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else {
    url.searchParams.set("api_key", apiKey);
  }

  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`TMDB API responded with HTTP ${response.status}`);
  }

  return response.json();
}

function scoreSearchCandidate(candidate, spec) {
  let score = 0;
  const targetLang = LANGUAGE_CODES[spec.language];
  const titleLower = (candidate.title || "").toLowerCase();
  const origLower = (candidate.original_title || "").toLowerCase();
  const targetLower = spec.title.toLowerCase();

  if (titleLower === targetLower || origLower === targetLower) {
    score += 50;
  } else if (
    titleLower.includes(targetLower) ||
    targetLower.includes(titleLower)
  ) {
    score += 20;
  }

  if (targetLang && candidate.original_language === targetLang) {
    score += 40;
  }

  if (spec.year && candidate.release_date) {
    const candidateYear = Number(candidate.release_date.slice(0, 4));
    const diff = Math.abs(candidateYear - spec.year);
    if (diff === 0) score += 35;
    else if (diff === 1) score += 15;
    else score -= 20;
  }

  if (candidate.poster_path) score += 10;
  if (candidate.backdrop_path) score += 10;
  score += Math.min(10, Number(candidate.popularity || 0) / 20);

  return score;
}

async function fetchMovieFromTmdb(spec) {
  const searchQuery = spec.searchTitle || spec.title;
  const searchResult = await tmdbFetch("/search/movie", {
    query: searchQuery,
    include_adult: "false",
    language: "en-US",
  });

  const results = Array.isArray(searchResult.results)
    ? searchResult.results
    : [];

  if (!results.length) {
    return null;
  }

  const ranked = [...results].sort(
    (a, b) => scoreSearchCandidate(b, spec) - scoreSearchCandidate(a, spec)
  );
  const best = ranked[0];

  const details = await tmdbFetch(`/movie/${best.id}`, {
    language: "en-US",
  });

  const genres = Array.isArray(details.genres)
    ? details.genres
        .map((g) => g.name)
        .filter(Boolean)
        .slice(0, 3)
        .join(", ")
    : "";

  const releaseDate =
    details.release_date && /^\d{4}-\d{2}-\d{2}$/.test(details.release_date)
      ? new Date(`${details.release_date}T00:00:00Z`)
      : null;

  const runtime =
    typeof details.runtime === "number" && details.runtime > 0
      ? details.runtime
      : null;

  const rating =
    typeof details.vote_average === "number" && details.vote_average > 0
      ? Number(details.vote_average.toFixed(1))
      : null;

  return {
    tmdbId: details.id,
    title: spec.title,
    description: details.overview?.trim() || null,
    genre: genres || null,
    duration: runtime,
    releaseDate,
    rating,
    posterUrl: details.poster_path
      ? `${TMDB_IMAGE_BASE}/w500${details.poster_path}`
      : null,
    bannerUrl: details.backdrop_path
      ? `${TMDB_IMAGE_BASE}/w1280${details.backdrop_path}`
      : null,
  };
}

module.exports = {
  hasTmdbCredentials,
  fetchMovieFromTmdb,
};
