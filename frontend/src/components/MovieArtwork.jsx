import { useState } from "react";
import { Clapperboard, Star } from "lucide-react";

const FALLBACK_THEMES = {
  Telugu: "fallback-telugu",
  Hindi: "fallback-hindi",
  English: "fallback-english",
};

export function MoviePoster({
  movie,
  title,
  posterUrl,
  language,
  genre,
  className = "",
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const resolvedTitle = title ?? movie?.title ?? "CineVerse Feature";
  const resolvedUrl = posterUrl ?? movie?.posterUrl ?? null;
  const resolvedLang = language ?? movie?.language ?? "";
  const resolvedGenre = genre ?? movie?.genre ?? "";
  const themeClass = FALLBACK_THEMES[resolvedLang] || "fallback-english";

  if (resolvedUrl && !imgFailed) {
    return (
      <div className={`artwork-poster ${className}`}>
        <img
          src={resolvedUrl}
          alt={`${resolvedTitle} poster`}
          loading="lazy"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className={`artwork-poster artwork-fallback ${themeClass} ${className}`}>
      <div className="fallback-inner">
        <Clapperboard size={26} className="fallback-icon" />
        <span className="fallback-kicker">
          {resolvedLang ? resolvedLang.toUpperCase() : "CINEVERSE"}
        </span>
        <strong className="fallback-title">{resolvedTitle}</strong>
        {resolvedGenre && resolvedGenre !== "Awaiting Metadata Sync" && (
          <small className="fallback-genre">{resolvedGenre}</small>
        )}
      </div>
    </div>
  );
}

export function RatingBadge({ movie, className = "" }) {
  const rating = movie?.rating;
  const source = movie?.ratingSource;

  return (
    <span className={`rating-pill ${className}`}>
      <Star size={13} fill="currentColor" />
      <span>{rating !== null && rating !== undefined ? rating : "NR"}</span>
      {source && <small className="rating-source">{source}</small>}
    </span>
  );
}
