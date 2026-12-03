export function formatPrice(paise) {
  const amount = Number(paise || 0) / 100;
  const hasDecimals = Number(paise || 0) % 100 !== 0;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDuration(minutes) {
  const total = Number(minutes || 0);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return `${hours}h ${mins}m`;
}

export function formatShowTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatShowDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function getLocalDateKey(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function getFriendlyDateLabel(dateKey) {
  if (!dateKey) return "";

  const now = new Date();
  const todayKey = getLocalDateKey(now.toISOString());
  const tomorrow = new Date(now.getTime() + 86400000);
  const tomorrowKey = getLocalDateKey(tomorrow.toISOString());

  if (dateKey === todayKey) return "Today";
  if (dateKey === tomorrowKey) return "Tomorrow";

  const [year, month, day] = dateKey.split("-").map(Number);
  const dateObj = new Date(year, month - 1, day);
  return dateObj.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

const movieThemeById = {
  "movie-001": "poster-space",
  "movie-002": "poster-action",
  "movie-003": "poster-thriller",
  "movie-004": "poster-romance",
};

export function getMovieThemeClass(movie) {
  if (!movie) return "poster-space";
  if (movieThemeById[movie.id]) {
    return movieThemeById[movie.id];
  }

  const genre = (movie.genre || "").toLowerCase();
  if (genre.includes("action")) return "poster-action";
  if (genre.includes("thriller") || genre.includes("mystery")) {
    return "poster-thriller";
  }
  if (genre.includes("romance") || genre.includes("drama")) {
    return "poster-romance";
  }
  return "poster-space";
}
