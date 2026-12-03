import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Info,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Ticket,
  X,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import MovieCard from "../components/MovieCard";
import { MoviePoster, RatingBadge } from "../components/MovieArtwork";
import api, { getErrorMessage } from "../services/api";
import { formatDuration } from "../utils/format";

const LANGUAGES = ["All", "Telugu", "Hindi", "English"];

function MovieGridSkeleton() {
  return (
    <div className="movie-grid" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, idx) => (
        <div key={idx} className="movie-card skeleton-card">
          <div className="skeleton-poster shimmer" />
          <div className="movie-info">
            <div className="skeleton-line wide shimmer" />
            <div className="skeleton-line medium shimmer" />
            <div className="skeleton-line btn shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
}

function MovieCollection({ id, kicker, title, movies }) {
  if (!movies.length) return null;

  return (
    <section className="catalog-shelf container" id={id}>
      <div className="shelf-header">
        <div>
          <span className="gold-kicker">{kicker}</span>
          <h2>{title}</h2>
        </div>
        <span className="shelf-count">{movies.length} Films</span>
      </div>

      <div className="movie-grid">
        {movies.map((movie) => (
          <MovieCard key={movie.id} movie={movie} />
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") || "";

  const [movies, setMovies] = useState([]);
  const [language, setLanguage] = useState("All");
  const [genreFilter, setGenreFilter] = useState("All");
  const [search, setSearch] = useState(initialQuery);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  // Keep search synchronized if user submits from Navbar or navigates history
  const urlQuery = searchParams.get("q") || "";
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery);
    setSearch(urlQuery);
  }

  const fetchMovies = useCallback(async () => {
    const response = await api.get("/movies");
    setMovies(response.data.movies || []);
    setError("");
  }, []);

  async function handleRetry() {
    setLoading(true);
    setError("");
    try {
      await fetchMovies();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        await fetchMovies();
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
  }, [fetchMovies]);

  const heroSlides = useMemo(() => {
    if (!movies.length) return [];
    const prioritized = [...movies].sort((a, b) => {
      const aReal = a.id.startsWith("tmdb-") ? 1 : 0;
      const bReal = b.id.startsWith("tmdb-") ? 1 : 0;
      if (bReal !== aReal) return bReal - aReal;
      const aPoster = a.posterUrl ? 1 : 0;
      const bPoster = b.posterUrl ? 1 : 0;
      if (bPoster !== aPoster) return bPoster - aPoster;
      return (b.rating ?? 0) - (a.rating ?? 0);
    });
    return prioritized.slice(0, 6);
  }, [movies]);

  useEffect(() => {
    if (paused || heroSlides.length <= 1) return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % heroSlides.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [paused, heroSlides.length]);

  const safeSlideIndex =
    heroSlides.length > 0 ? slideIndex % heroSlides.length : 0;
  const activeSlide = heroSlides[safeSlideIndex] || null;

  const availableGenres = useMemo(() => {
    const set = new Set();
    for (const m of movies) {
      if (!m.genre || m.genre === "Awaiting Metadata Sync") continue;
      for (const part of m.genre.split(",")) {
        const cleaned = part.trim();
        if (cleaned) set.add(cleaned);
      }
    }
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [movies]);

  const filteredMovies = useMemo(() => {
    const query = search.trim().toLowerCase();
    return movies.filter((movie) => {
      const matchesLanguage =
        language === "All" || movie.language === language;

      const movieGenres = (movie.genre || "")
        .split(",")
        .map((g) => g.trim().toLowerCase());
      const matchesGenre =
        genreFilter === "All" ||
        movieGenres.includes(genreFilter.toLowerCase());

      const matchesSearch =
        !query ||
        movie.title.toLowerCase().includes(query) ||
        (movie.genre || "").toLowerCase().includes(query) ||
        (movie.language || "").toLowerCase().includes(query);

      return matchesLanguage && matchesGenre && matchesSearch;
    });
  }, [movies, language, genreFilter, search]);

  const nowShowingMovies = useMemo(() => {
    const priority = movies.filter(
      (m) => m.isOrganiserEvent || m.id.startsWith("tmdb-")
    );
    return (priority.length >= 5 ? priority : movies).slice(0, 5);
  }, [movies]);

  const teluguMovies = useMemo(
    () => movies.filter((m) => m.language === "Telugu"),
    [movies]
  );
  const bollywoodMovies = useMemo(
    () => movies.filter((m) => m.language === "Hindi"),
    [movies]
  );
  const hollywoodMovies = useMemo(
    () => movies.filter((m) => m.language === "English"),
    [movies]
  );

  const hasActiveFilter =
    language !== "All" || genreFilter !== "All" || search.trim() !== "";

  function goPrevSlide() {
    if (!heroSlides.length) return;
    setSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);
  }

  function goNextSlide() {
    if (!heroSlides.length) return;
    setSlideIndex((prev) => (prev + 1) % heroSlides.length);
  }

  function handleSearchChange(value) {
    setSearch(value);
    if (value.trim()) {
      setSearchParams({ q: value.trim() }, { replace: true });
    } else if (searchParams.has("q")) {
      setSearchParams({}, { replace: true });
    }
  }

  function resetFilters() {
    setLanguage("All");
    setGenreFilter("All");
    setSearch("");
    if (searchParams.has("q")) {
      setSearchParams({}, { replace: true });
    }
  }

  return (
    <main className="home-page">
      <section className="hero-stage" aria-label="Featured film spotlight">
        <div className="hero-spotlight-glow" aria-hidden="true" />

        {activeSlide ? (
          <div className="container hero-stage-grid">
            <div className="hero-editorial-copy">
              <div className="hero-kicker-row">
                <span className="gold-badge">
                  <Sparkles size={12} />
                  FEATURED PRESENTATION
                </span>
                <span className="hero-lang-tag">{activeSlide.language}</span>
                <span className="hero-genre-tag">{activeSlide.genre}</span>
              </div>

              <h1>{activeSlide.title}</h1>

              <div className="hero-metrics-row">
                <RatingBadge movie={activeSlide} />
                <span className="meta-dot">·</span>
                <span className="hero-metric">
                  <Clock size={14} />
                  {formatDuration(activeSlide.duration)}
                </span>
                <span className="meta-dot">·</span>
                <span className="hero-metric">Demo Screenings</span>
              </div>

              <p className="hero-synopsis">
                {activeSlide.description?.length > 210
                  ? `${activeSlide.description.slice(0, 207)}...`
                  : activeSlide.description}
              </p>

              <div className="hero-actions-row">
                <Link
                  to={`/movies/${activeSlide.id}#showtimes`}
                  className="gold-button large-button"
                >
                  <Ticket size={18} />
                  Book Tickets
                </Link>

                <Link
                  to={`/movies/${activeSlide.id}`}
                  className="gold-outline-button large-button"
                >
                  View Details
                </Link>
              </div>

              {heroSlides.length > 1 && (
                <div className="hero-carousel-bar">
                  <div className="hero-dots" role="tablist" aria-label="Carousel slides">
                    {heroSlides.map((slide, idx) => (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={idx === safeSlideIndex}
                        aria-label={`Spotlight ${slide.title}`}
                        className={
                          idx === safeSlideIndex ? "hero-dot active" : "hero-dot"
                        }
                        onClick={() => setSlideIndex(idx)}
                      />
                    ))}
                  </div>

                  <div className="hero-nav-arrows">
                    <button
                      type="button"
                      className="carousel-arrow-btn"
                      onClick={() => setPaused((p) => !p)}
                      aria-label={paused ? "Play carousel" : "Pause carousel"}
                    >
                      {paused ? <Play size={14} /> : <Pause size={14} />}
                    </button>
                    <button
                      type="button"
                      className="carousel-arrow-btn"
                      onClick={goPrevSlide}
                      aria-label="Previous featured movie"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      className="carousel-arrow-btn"
                      onClick={goNextSlide}
                      aria-label="Next featured movie"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="hero-poster-showcase">
              <Link
                to={`/movies/${activeSlide.id}`}
                className="hero-poster-frame"
                aria-label={`View ${activeSlide.title}`}
              >
                <MoviePoster movie={activeSlide} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="container hero-stage-grid">
            <div className="hero-editorial-copy">
              <span className="gold-badge">CINEVERSE</span>
              <h1>
                {loading
                  ? "Curating Tonight's Screenings..."
                  : "Private Reserve Cinema Booking"}
              </h1>
              <p className="hero-synopsis">
                Explore Telugu Cinema, Bollywood, and Hollywood titles with
                realistic 60-seat selection and instant digital passes.
              </p>
            </div>
          </div>
        )}
      </section>

      <section
        className="container filter-bar-shell"
        id="catalogue"
        aria-label="Catalogue filters"
      >
        <div className="filter-bar-row">
          <div className="search-box">
            <Search size={16} />
            <input
              placeholder="Search movies by title, genre, or language..."
              aria-label="Search movies"
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="clear-search-btn"
                onClick={() => handleSearchChange("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="filters" role="tablist" aria-label="Language filter">
            {LANGUAGES.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={language === item}
                className={language === item ? "filter active" : "filter"}
                onClick={() => setLanguage(item)}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="genre-select-wrap">
            <label htmlFor="genre-filter">Genre</label>
            <select
              id="genre-filter"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
            >
              {availableGenres.map((genre) => (
                <option key={genre} value={genre}>
                  {genre === "All" ? "All Genres" : genre}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              className="gold-outline-button compact-btn"
              onClick={resetFilters}
            >
              Clear
            </button>
          )}
        </div>

        <div className="demo-strip">
          <Info size={14} />
          <span>
            Demonstration platform with simulated screenings &amp; payments — no
            real theatre sales or current theatrical availability implied.
          </span>
        </div>
      </section>

      {error && (
        <section className="container page-section">
          <div className="error-message error-with-action" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="gold-outline-button compact-btn"
              onClick={handleRetry}
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        </section>
      )}

      {loading ? (
        <section className="container page-section">
          <MovieGridSkeleton />
        </section>
      ) : hasActiveFilter ? (
        <section className="catalog-shelf container">
          <div className="shelf-header">
            <div>
              <span className="gold-kicker">SEARCH &amp; FILTERED RESULTS</span>
              <h2>
                {language !== "All" ? `${language} ` : ""}Collection
                {genreFilter !== "All" ? ` · ${genreFilter}` : ""}
              </h2>
            </div>
            <span className="shelf-count">{filteredMovies.length} Films</span>
          </div>

          {filteredMovies.length === 0 ? (
            <div className="panel empty-state">
              <Film size={32} className="muted-icon" />
              <h3>No matching movies found</h3>
              <p>Try adjusting your search query, language, or genre filter.</p>
              <button
                type="button"
                className="gold-button"
                onClick={resetFilters}
              >
                Show All Movies
              </button>
            </div>
          ) : (
            <div className="movie-grid">
              {filteredMovies.map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <MovieCollection
            id="now-showing"
            kicker="CURATED DEMO LINEUP"
            title="Now Showing — Demo Screenings"
            movies={nowShowingMovies}
          />
          <MovieCollection
            id="telugu-cinema"
            kicker="REGIONAL PREMIERES"
            title="Telugu Cinema"
            movies={teluguMovies}
          />
          <MovieCollection
            id="bollywood"
            kicker="HINDI BLOCKBUSTERS"
            title="Bollywood"
            movies={bollywoodMovies}
          />
          <MovieCollection
            id="hollywood"
            kicker="GLOBAL CINEMA"
            title="Hollywood"
            movies={hollywoodMovies}
          />
          <MovieCollection
            id="all-movies"
            kicker="COMPLETE ARCHIVE"
            title="All Movies"
            movies={movies}
          />
        </>
      )}
    </main>
  );
}
