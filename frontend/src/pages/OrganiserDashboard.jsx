import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clapperboard,
  Clock,
  ExternalLink,
  MapPin,
  PlusCircle,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

import { MoviePoster } from "../components/MovieArtwork";
import api, { getErrorMessage } from "../services/api";
import {
  formatDuration,
  formatPrice,
  formatShowDate,
  formatShowTime,
} from "../utils/format";

const CAPACITY_PRESETS = [30, 40, 60, 80, 100];

function getDefaultDateInput() {
  const tomorrow = new Date(Date.now() + 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(tomorrow);
}

export default function OrganiserDashboard() {
  const [screens, setScreens] = useState([]);
  const [movies, setMovies] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(null);

  const [movieMode, setMovieMode] = useState("new");
  const [movieId, setMovieId] = useState("");
  const [movieTitle, setMovieTitle] = useState("");
  const [language, setLanguage] = useState("English");
  const [genre, setGenre] = useState("Drama, Thriller");
  const [duration, setDuration] = useState(140);
  const [description, setDescription] = useState("");
  const [posterUrl, setPosterUrl] = useState("");

  const [screenId, setScreenId] = useState("");
  const [screeningDate, setScreeningDate] = useState(getDefaultDateInput);
  const [startTimeValue, setStartTimeValue] = useState("18:30");
  const [capacity, setCapacity] = useState(60);
  const [basePriceInr, setBasePriceInr] = useState(150);
  const [premiumPriceInr, setPremiumPriceInr] = useState(250);
  const [reclinerPriceInr, setReclinerPriceInr] = useState(350);
  const [useCustomTiers, setUseCustomTiers] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const fetchContext = useCallback(async () => {
    try {
      const res = await api.get("/organiser/context");
      const data = res.data;
      setScreens(data.screens || []);
      setMovies(data.movies || []);
      setEvents(data.events || []);

      if (data.screens?.length) {
        setScreenId((prev) => prev || data.screens[0].id);
      }
      if (data.movies?.length) {
        setMovieId((prev) => prev || data.movies[0].id);
      }
      setError("");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const refreshContext = useCallback(async () => {
    setRefreshing(true);
    await fetchContext();
  }, [fetchContext]);

  useEffect(() => {
    let active = true;
    api
      .get("/organiser/context")
      .then((res) => {
        if (!active) return;
        const data = res.data;
        setScreens(data.screens || []);
        setMovies(data.movies || []);
        setEvents(data.events || []);
        if (data.screens?.length) {
          setScreenId((prev) => prev || data.screens[0].id);
        }
        if (data.movies?.length) {
          setMovieId((prev) => prev || data.movies[0].id);
        }
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateEvent(event) {
    event.preventDefault();
    setError("");
    setSuccess(null);

    if (!screenId) {
      setError("Please select a theatre and screen.");
      return;
    }

    const capNum = Number(capacity);
    if (!Number.isInteger(capNum) || capNum < 10 || capNum > 200) {
      setError("Seating capacity must be a whole number between 10 and 200.");
      return;
    }

    const baseInrNum = Number(basePriceInr);
    if (!Number.isFinite(baseInrNum) || baseInrNum < 50 || baseInrNum > 5000) {
      setError("Ticket price must be between ₹50 and ₹5,000.");
      return;
    }

    const localStart = new Date(`${screeningDate}T${startTimeValue}:00`);
    if (Number.isNaN(localStart.getTime())) {
      setError("Please provide a valid screening date and start time.");
      return;
    }

    if (localStart.getTime() <= Date.now()) {
      setError("Screening date and start time must be in the future.");
      return;
    }

    const payload = {
      screenId,
      startTime: localStart.toISOString(),
      capacity: capNum,
      basePrice: Math.round(baseInrNum * 100),
    };

    if (useCustomTiers) {
      const premNum = Number(premiumPriceInr);
      const recNum = Number(reclinerPriceInr);
      if (
        !Number.isFinite(premNum) ||
        premNum < 50 ||
        premNum > 5000 ||
        !Number.isFinite(recNum) ||
        recNum < 50 ||
        recNum > 5000
      ) {
        setError("Tier prices must be between ₹50 and ₹5,000.");
        return;
      }
      payload.premiumPrice = Math.round(premNum * 100);
      payload.reclinerPrice = Math.round(recNum * 100);
    }

    if (movieMode === "existing") {
      if (!movieId) {
        setError("Please select a movie.");
        return;
      }
      payload.movieId = movieId;
    } else {
      const trimmedTitle = movieTitle.trim();
      const durNum = Number(duration);
      if (trimmedTitle.length < 2) {
        setError("Event or movie name must be at least 2 characters.");
        return;
      }
      if (!Number.isInteger(durNum) || durNum < 30 || durNum > 360) {
        setError("Duration must be between 30 and 360 minutes.");
        return;
      }
      payload.movieTitle = trimmedTitle;
      payload.language = language;
      payload.genre = genre.trim() || "Special Screening";
      payload.duration = durNum;
      if (description.trim().length >= 10) {
        payload.description = description.trim();
      }
      if (posterUrl.trim()) {
        payload.posterUrl = posterUrl.trim();
      }
    }

    setSubmitting(true);
    try {
      const res = await api.post("/organiser/events", payload);
      setSuccess(res.data);
      if (movieMode === "new") {
        setMovieTitle("");
        setDescription("");
        setPosterUrl("");
      }
      await refreshContext();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteEvent(showId) {
    setDeletingId(showId);
    setError("");
    try {
      await api.delete(`/organiser/events/${showId}`);
      setEvents((prev) => prev.filter((item) => item.id !== showId));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDeletingId("");
    }
  }

  return (
    <main className="organiser-page container">
      <div className="bookings-header">
        <div>
          <span className="gold-kicker">ORGANISER STUDIO</span>
          <h1>Create &amp; Manage Screening Events</h1>
        </div>

        <button
          type="button"
          className="gold-outline-button compact-btn"
          onClick={refreshContext}
          disabled={refreshing}
        >
          <RefreshCw size={14} className={refreshing ? "spin" : ""} />
          {refreshing ? "Syncing..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="confirmed-banner organiser-success" role="status">
          <CheckCircle2 size={22} />
          <div className="organiser-success-body">
            <h2>Event Published to Live Catalogue</h2>
            <p>
              <strong>{success.movie?.title}</strong> scheduled at{" "}
              {success.show?.theatreName} · {success.show?.screenName} with{" "}
              <strong>{success.show?.capacity} seats</strong>.
            </p>
            <div className="organiser-success-links">
              <Link
                to={`/shows/${success.show?.id}`}
                className="gold-button compact-btn"
              >
                Open Live Seat Map
                <ExternalLink size={13} />
              </Link>
              <Link
                to={`/movies/${success.movie?.id}`}
                className="gold-outline-button compact-btn"
              >
                View Movie Page
              </Link>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="empty-state">Loading organiser studio...</div>
      ) : (
        <div className="organiser-grid">
          <section className="organiser-panel" aria-label="Create screening event">
            <div className="organiser-panel-head">
              <PlusCircle size={18} className="gold-text" />
              <h2>New Screening Event</h2>
            </div>

            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={movieMode === "new"}
                className={movieMode === "new" ? "auth-tab active" : "auth-tab"}
                onClick={() => setMovieMode("new")}
              >
                New Event / Film
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={movieMode === "existing"}
                className={
                  movieMode === "existing" ? "auth-tab active" : "auth-tab"
                }
                onClick={() => setMovieMode("existing")}
              >
                Existing Catalogue Film
              </button>
            </div>

            <form className="organiser-form" onSubmit={handleCreateEvent}>
              {movieMode === "existing" ? (
                <label className="form-field">
                  <span>Select Movie</span>
                  <div className="input-wrap">
                    <select
                      value={movieId}
                      onChange={(e) => setMovieId(e.target.value)}
                      disabled={submitting}
                    >
                      {movies.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title} ({m.language} · {formatDuration(m.duration)})
                        </option>
                      ))}
                    </select>
                  </div>
                </label>
              ) : (
                <>
                  <label className="form-field">
                    <span>Event or Movie Name</span>
                    <div className="input-wrap">
                      <input
                        type="text"
                        placeholder="e.g. Grand Premiere: Midnight Symphony"
                        value={movieTitle}
                        onChange={(e) => setMovieTitle(e.target.value)}
                        disabled={submitting}
                        required
                      />
                    </div>
                  </label>

                  <div className="organiser-two-col">
                    <label className="form-field">
                      <span>Language</span>
                      <div className="input-wrap">
                        <select
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                          disabled={submitting}
                        >
                          <option value="English">English</option>
                          <option value="Telugu">Telugu</option>
                          <option value="Hindi">Hindi</option>
                        </select>
                      </div>
                    </label>

                    <label className="form-field">
                      <span>Duration (minutes)</span>
                      <div className="input-wrap">
                        <input
                          type="number"
                          min={30}
                          max={360}
                          value={duration}
                          onChange={(e) => setDuration(e.target.value)}
                          disabled={submitting}
                          required
                        />
                      </div>
                    </label>
                  </div>

                  <div className="organiser-two-col">
                    <label className="form-field">
                      <span>Genre</span>
                      <div className="input-wrap">
                        <input
                          type="text"
                          placeholder="Action, Drama"
                          value={genre}
                          onChange={(e) => setGenre(e.target.value)}
                          disabled={submitting}
                        />
                      </div>
                    </label>

                    <label className="form-field">
                      <span>Poster URL (optional)</span>
                      <div className="input-wrap">
                        <input
                          type="url"
                          placeholder="https://..."
                          value={posterUrl}
                          onChange={(e) => setPosterUrl(e.target.value)}
                          disabled={submitting}
                        />
                      </div>
                    </label>
                  </div>

                  <label className="form-field">
                    <span>Synopsis (optional)</span>
                    <div className="input-wrap">
                      <input
                        type="text"
                        placeholder="Short event or film description..."
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        disabled={submitting}
                      />
                    </div>
                  </label>
                </>
              )}

              <label className="form-field">
                <span>Theatre &amp; Screen</span>
                <div className="input-wrap">
                  <select
                    value={screenId}
                    onChange={(e) => setScreenId(e.target.value)}
                    disabled={submitting}
                  >
                    {screens.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.theatreName} ({sc.city}) · {sc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </label>

              <div className="organiser-two-col">
                <label className="form-field">
                  <span>Screening Date</span>
                  <div className="input-wrap">
                    <input
                      type="date"
                      value={screeningDate}
                      onChange={(e) => setScreeningDate(e.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                </label>

                <label className="form-field">
                  <span>Start Time</span>
                  <div className="input-wrap">
                    <input
                      type="time"
                      value={startTimeValue}
                      onChange={(e) => setStartTimeValue(e.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                </label>
              </div>

              <div className="form-field">
                <span>Fixed Seating Capacity (10–200 seats)</span>
                <div className="capacity-presets">
                  {CAPACITY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={
                        Number(capacity) === preset ? "filter active" : "filter"
                      }
                      onClick={() => setCapacity(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="input-wrap">
                  <Users size={16} />
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <label className="form-field">
                <span>Base Ticket Price (INR ₹)</span>
                <div className="input-wrap">
                  <input
                    type="number"
                    min={50}
                    max={5000}
                    step={10}
                    value={basePriceInr}
                    onChange={(e) => setBasePriceInr(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </label>

              <label className="organiser-checkbox">
                <input
                  type="checkbox"
                  checked={useCustomTiers}
                  onChange={(e) => setUseCustomTiers(e.target.checked)}
                />
                <span>
                  Set separate Premium (Rows D–E) and Recliner (Row F) prices
                </span>
              </label>

              {useCustomTiers && (
                <div className="organiser-two-col">
                  <label className="form-field">
                    <span>Premium Price (₹)</span>
                    <div className="input-wrap">
                      <input
                        type="number"
                        min={50}
                        max={5000}
                        value={premiumPriceInr}
                        onChange={(e) => setPremiumPriceInr(e.target.value)}
                      />
                    </div>
                  </label>

                  <label className="form-field">
                    <span>Recliner Price (₹)</span>
                    <div className="input-wrap">
                      <input
                        type="number"
                        min={50}
                        max={5000}
                        value={reclinerPriceInr}
                        onChange={(e) => setReclinerPriceInr(e.target.value)}
                      />
                    </div>
                  </label>
                </div>
              )}

              <button
                type="submit"
                className="gold-button checkout-cta"
                disabled={submitting}
              >
                <Clapperboard size={16} />
                {submitting
                  ? "Creating Screening & Inventory..."
                  : "Create Screening Event"}
              </button>
            </form>
          </section>

          <section className="organiser-panel" aria-label="Managed screening events">
            <div className="organiser-panel-head">
              <Calendar size={18} className="gold-text" />
              <h2>Scheduled Events ({events.length})</h2>
            </div>

            {events.length === 0 ? (
              <div className="checkout-empty">
                <AlertTriangle size={22} />
                <p>
                  No events created under your organiser account yet. Use the
                  form to schedule a screening with live seat inventory.
                </p>
              </div>
            ) : (
              <div className="organiser-events-list">
                {events.map((ev) => {
                  const hasActiveOrBooked =
                    ev.heldSeats > 0 || ev.bookedSeats > 0;
                  return (
                    <article key={ev.id} className="organiser-event-card">
                      <div className="organiser-event-poster">
                        <MoviePoster
                          title={ev.movieTitle}
                          posterUrl={ev.posterUrl}
                          language={ev.language}
                          genre={ev.genre}
                        />
                      </div>

                      <div className="organiser-event-body">
                        <div className="organiser-event-top">
                          <h3>{ev.movieTitle}</h3>
                          <span className="slot-screen">{ev.screenName}</span>
                        </div>

                        <p className="organiser-event-meta">
                          <MapPin size={13} />
                          {ev.theatreName} ·{" "}
                          <Clock size={13} />
                          {formatShowDate(ev.startTime)} at{" "}
                          {formatShowTime(ev.startTime)}
                        </p>

                        <div className="organiser-inventory-row">
                          <span className="availability-pill available">
                            {ev.availableSeats} / {ev.capacity} available
                          </span>
                          <span className="organiser-stat-chip">
                            Held: {ev.heldSeats}
                          </span>
                          <span className="organiser-stat-chip">
                            Booked: {ev.bookedSeats}
                          </span>
                          <span className="organiser-stat-chip">
                            Base: {formatPrice(ev.basePrice)}
                          </span>
                        </div>

                        <div className="organiser-event-actions">
                          <Link
                            to={`/shows/${ev.id}`}
                            className="gold-outline-button compact-btn"
                          >
                            View Auditorium
                          </Link>

                          {!hasActiveOrBooked && (
                            <button
                              type="button"
                              className="danger-button compact-btn"
                              disabled={deletingId === ev.id}
                              onClick={() => handleDeleteEvent(ev.id)}
                            >
                              <Trash2 size={13} />
                              {deletingId === ev.id ? "Removing..." : "Remove"}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
