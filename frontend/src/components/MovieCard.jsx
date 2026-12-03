import { Clock } from "lucide-react";
import { Link } from "react-router-dom";

import { MoviePoster, RatingBadge } from "./MovieArtwork";
import { formatDuration } from "../utils/format";

export default function MovieCard({ movie }) {
  return (
    <article className="movie-card">
      <Link to={`/movies/${movie.id}`} className="movie-poster-link">
        <div className="movie-poster-frame">
          <MoviePoster movie={movie} />
        </div>
      </Link>

      <div className="movie-info">
        <h3 title={movie.title}>{movie.title}</h3>

        <div className="movie-card-rating-row">
          <RatingBadge movie={movie} />
          <span className="movie-lang-label">{movie.language}</span>
        </div>

        <div className="movie-card-meta-row">
          <span className="movie-genre-text" title={movie.genre}>
            {movie.genre}
          </span>
          <span className="meta-dot">·</span>
          <span className="movie-duration-inline">
            <Clock size={12} />
            {formatDuration(movie.duration)}
          </span>
        </div>

        <Link to={`/movies/${movie.id}`} className="gold-outline-button card-cta">
          Book Now
        </Link>
      </div>
    </article>
  );
}
