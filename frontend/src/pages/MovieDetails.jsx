import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  Film,
  Globe,
  Info,
  MapPin,
  RefreshCw,
  Ticket,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { MoviePoster, RatingBadge } from "../components/MovieArtwork";
import api, { getErrorMessage } from "../services/api";
import {
  formatDuration,
  formatPrice,
  formatShowDate,
  formatShowTime,
  getFriendlyDateLabel,
  getLocalDateKey,
} from "../utils/format";

export default function MovieDetails() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [movie, setMovie] = useState(null);
  const [shows, setShows] = useState([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTheatre, setSelectedTheatre] = useState("All");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchMovieAndShows = useCallback(async () => {
    const [movieRes, showsRes] = await Promise.all([
      api.get(`/movies/${id}`),
      api.get(`/movies/${id}/shows`),
    ]);
    const fetchedMovie = movieRes.data.movie;
    const fetchedShows = showsRes.data.shows || [];

    setMovie(fetchedMovie);
    setShows(fetchedShows);

    const keys = Array.from(
      new Set(fetchedShows.map((show) => getLocalDateKey(show.startTime)))
    );
    if (keys.length > 0) {
      setSelectedDate((prev) => (prev && keys.includes(prev) ? prev : keys[0]));
    } else {
      setSelectedDate("");
    }
  }, [id]);

  async function handleRefresh() {
    setRefreshing(true);
    setError("");
    try {
      await fetchMovieAndShows();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        await fetchMovieAndShows();
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [fetchMovieAndShows]);

  const dateKeys = useMemo(() => {
    return Array.from(
      new Set(shows.map((show) => getLocalDateKey(show.startTime)))
    );
  }, [shows]);

  const theatreOptions = useMemo(() => {
    const names = Array.from(new Set(shows.map((s) => s.theatreName)));
    return ["All", ...names];
  }, [shows]);

  const theatreGroups = useMemo(() => {
    const filtered = shows.filter((s) => {
      const matchDate =
        !selectedDate || getLocalDateKey(s.startTime) === selectedDate;
      const matchTheatre =
        selectedTheatre === "All" || s.theatreName === selectedTheatre;
      return matchDate && matchTheatre;
    });

    const groups = new Map();
    for (const show of filtered) {
      const key = `${show.theatreName}__${show.city}`;
      if (!groups.has(key)) {
        groups.set(key, {
          theatreName: show.theatreName,
          city: show.city,
          shows: [],
        });
      }
      groups.get(key).shows.push(show);
    }
    return Array.from(groups.values());
  }, [shows, selectedDate, selectedTheatre]);

  if (loading) {
    return (
      <main className="container page-section">
        <div className="details-skeleton">
          <div className="skeleton-poster shimmer" />
          <div className="details-skeleton-copy">
            <div className="skeleton-line wide shimmer" />
            <div className="skeleton-line medium shimmer" />
            <div className="skeleton-line wide shimmer" />
          </div>
        </div>
      </main>
    );
  }

  if (error || !movie) {
    return (
      <main className="container page-section">
        <div className="error-message">{error || "Movie not found"}</div>
        <Link to="/" className="gold-outline-button">
          <ArrowLeft size={16} />
          Back to Movies
        </Link>
      </main>
    );
  }

  return (
    <main className="movie-details-page">
      <section className="details-editorial-stage">
        <div className="details-stage-glow" aria-hidden="true" />

        <div className="container details-hero-inner">
          <Link to="/" className="back-link">
            <ArrowLeft size={15} />
            Back to Catalogue
          </Link>

          <div className="details-hero-grid">
            <div className="details-poster-frame">
              <MoviePoster movie={movie} />
            </div>

            <div className="details-summary">
              <span className="gold-badge">DEMO SCREENING · FEATURE FILM</span>
              <h1>{movie.title}</h1>

              <div className="details-badges">
                <RatingBadge movie={movie} />
                <span className="editorial-meta-pill">
                  <Globe size={14} />
                  {movie.language}
                </span>
                <span className="editorial-meta-pill">
                  <Film size={14} />
                  {movie.genre}
                </span>
                <span className="editorial-meta-pill">
                  <Clock size={14} />
                  {formatDuration(movie.duration)}
                </span>
                {movie.releaseDate && (
                  <span className="editorial-meta-pill">
                    <Calendar size={14} />
                    Released {formatShowDate(movie.releaseDate)}
                  </span>
                )}
              </div>

              <p className="details-description">{movie.description}</p>

              <div className="tier-pricing-bar">
                <span className="pricing-heading">Auditorium Seating Tiers</span>
                <div className="pricing-tiers">
                  <span>
                    Regular <strong>₹150</strong>
                  </span>
                  <span className="meta-dot">·</span>
                  <span>
                    Premium <strong>₹250</strong>
                  </span>
                  <span className="meta-dot">·</span>
                  <span>
                    Recliner <strong>₹350</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="container showtimes-section" id="showtimes">
        <div className="showtimes-header">
          <div>
            <span className="gold-kicker">SIMULATED THEATRE SCHEDULE</span>
            <h2>Select Date &amp; Showtime</h2>
          </div>

          <button
            type="button"
            className="gold-outline-button compact-btn"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? "spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh Availability"}
          </button>
        </div>

        <div className="demo-strip">
          <Info size={14} />
          <span>
            Simulated showtimes and 60-seat auditorium inventory for demonstration
            purposes.
          </span>
        </div>

        {dateKeys.length === 0 ? (
          <div className="panel empty-state">
            <Ticket size={32} className="muted-icon" />
            <h3>No upcoming showtimes</h3>
            <p>Check back later for new simulated screenings of {movie.title}.</p>
          </div>
        ) : (
          <>
            <div className="showtime-filters-bar">
              <div
                className="date-pills-scroll"
                role="tablist"
                aria-label="Show dates"
              >
                {dateKeys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={selectedDate === key}
                    className={
                      selectedDate === key ? "date-pill active" : "date-pill"
                    }
                    onClick={() => setSelectedDate(key)}
                  >
                    <span>{getFriendlyDateLabel(key)}</span>
                    <small>{key}</small>
                  </button>
                ))}
              </div>

              {theatreOptions.length > 2 && (
                <div className="theatre-filter-pills">
                  {theatreOptions.map((th) => (
                    <button
                      key={th}
                      type="button"
                      className={
                        selectedTheatre === th ? "filter active" : "filter"
                      }
                      onClick={() => setSelectedTheatre(th)}
                    >
                      {th === "All" ? "All Theatres" : th}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="theatre-list">
              {theatreGroups.map((group) => (
                <div
                  key={`${group.theatreName}-${group.city}`}
                  className="theatre-card"
                >
                  <div className="theatre-card-head">
                    <div>
                      <h3>{group.theatreName}</h3>
                      <p className="theatre-location">
                        <MapPin size={14} />
                        {group.city} ·{" "}
                        {group.shows[0]?.capacity ?? 60}-Seat Auditorium
                      </p>
                    </div>
                    <span className="gold-kicker">DEMO SCREENINGS</span>
                  </div>

                  <div className="showtime-grid">
                    {group.shows.map((show) => {
                      const available = Number(show.availableSeats ?? 0);
                      const capacity = Number(show.capacity ?? 60);
                      const isSoldOut = available <= 0;
                      const isFillingFast = available > 0 && available <= 15;

                      const statusClass = isSoldOut
                        ? "sold-out"
                        : isFillingFast
                          ? "filling-fast"
                          : "available";

                      return (
                        <button
                          key={show.id}
                          type="button"
                          disabled={isSoldOut}
                          className={`showtime-slot ${statusClass}`}
                          onClick={() => navigate(`/shows/${show.id}`)}
                        >
                          <div className="slot-top">
                            <span className="slot-time">
                              {formatShowTime(show.startTime)}
                            </span>
                            <span className="slot-screen">{show.screenName}</span>
                          </div>

                          <div className="slot-middle">
                            <span>Ends {formatShowTime(show.endTime)}</span>
                            <span>From {formatPrice(show.basePrice)}</span>
                          </div>

                          <div className="slot-bottom">
                            <span className={`availability-pill ${statusClass}`}>
                              {isSoldOut
                                ? "Sold Out"
                                : `${available} / ${capacity} open`}
                            </span>
                            {!isSoldOut && (
                              <span className="slot-cta">
                                Select Seats <ArrowRight size={13} />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
