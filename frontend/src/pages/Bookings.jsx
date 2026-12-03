import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  MapPin,
  QrCode,
  RefreshCw,
  Ticket,
  Timer,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { MoviePoster } from "../components/MovieArtwork";
import TicketModal from "../components/TicketModal";
import api, { getErrorMessage } from "../services/api";
import {
  formatPrice,
  formatShowDate,
  formatShowTime,
} from "../utils/format";
import {
  formatCountdown,
  formatDbTimestamp,
  getNormalizedHoldExpiryMs,
} from "../utils/time";

export default function Bookings() {
  const navigate = useNavigate();

  const [bookings, setBookings] = useState([]);
  const [activeHolds, setActiveHolds] = useState([]);
  const [holdExpiryMap, setHoldExpiryMap] = useState({});
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [selectedTicket, setSelectedTicket] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancellingId, setCancellingId] = useState("");
  const [cancellingHoldId, setCancellingHoldId] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const applyHoldsPayload = useCallback((holdsList, clientNow) => {
    const expiryMap = {};
    for (const hold of holdsList) {
      expiryMap[hold.id] = getNormalizedHoldExpiryMs(hold, clientNow);
    }
    setActiveHolds(holdsList);
    setHoldExpiryMap(expiryMap);
  }, []);

  const fetchBookingsAndHolds = useCallback(async () => {
    const [bookingsRes, holdsRes] = await Promise.all([
      api.get("/bookings"),
      api.get("/holds"),
    ]);
    const current = Date.now();
    setBookings(bookingsRes.data.bookings || []);
    applyHoldsPayload(holdsRes.data.holds || [], current);
    setNowMs(current);
  }, [applyHoldsPayload]);

  async function handleRefresh() {
    setRefreshing(true);
    setError("");

    try {
      await fetchBookingsAndHolds();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const [bookingsRes, holdsRes] = await Promise.all([
          api.get("/bookings"),
          api.get("/holds"),
        ]);
        if (!active) return;
        const current = Date.now();
        setBookings(bookingsRes.data.bookings || []);
        applyHoldsPayload(holdsRes.data.holds || [], current);
        setNowMs(current);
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

    loadInitial();
    return () => {
      active = false;
    };
  }, [applyHoldsPayload]);

  // Live countdown ticker for active holds; removes expired holds cleanly
  useEffect(() => {
    if (activeHolds.length === 0) return;

    const timerId = setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      const expiredExists = activeHolds.some(
        (h) => (holdExpiryMap[h.id] || 0) <= current
      );
      if (expiredExists) {
        setActiveHolds((prev) =>
          prev.filter((h) => (holdExpiryMap[h.id] || 0) > current)
        );
        setNotice(
          "An active reservation expired and its seats have been returned to inventory."
        );
        api
          .get("/holds")
          .then((res) => applyHoldsPayload(res.data.holds || [], Date.now()))
          .catch(() => {});
      }
    }, 250);

    return () => clearInterval(timerId);
  }, [activeHolds, holdExpiryMap, applyHoldsPayload]);

  const counts = useMemo(() => {
    const confirmed = bookings.filter((b) => b.status === "CONFIRMED").length;
    const cancelled = bookings.filter((b) => b.status === "CANCELLED").length;
    return {
      ALL: activeHolds.length + bookings.length,
      ACTIVE_HOLDS: activeHolds.length,
      CONFIRMED: confirmed,
      CANCELLED: cancelled,
    };
  }, [bookings, activeHolds]);

  const filteredBookings = useMemo(() => {
    if (filter === "ACTIVE_HOLDS") return [];
    if (filter === "ALL") return bookings;
    return bookings.filter((b) => b.status === filter);
  }, [bookings, filter]);

  const showActiveHoldsSection =
    (filter === "ALL" && activeHolds.length > 0) || filter === "ACTIVE_HOLDS";
  const showBookingsSection = filter !== "ACTIVE_HOLDS";

  async function handleCancelHold(hold) {
    setCancellingHoldId(hold.id);
    setError("");
    setNotice("");

    try {
      await api.delete(`/holds/${hold.id}`);
      try {
        sessionStorage.removeItem(`cineverse_active_hold_${hold.showId}`);
      } catch {
        // Ignore storage errors
      }
      setActiveHolds((prev) => prev.filter((item) => item.id !== hold.id));
      setNotice(
        `Reservation for ${hold.movieTitle} cancelled and seats (${(
          hold.seatLabels || []
        ).join(", ")}) returned to inventory.`
      );
    } catch (err) {
      setError(getErrorMessage(err));
      await fetchBookingsAndHolds().catch(() => {});
    } finally {
      setCancellingHoldId("");
    }
  }

  async function handleConfirmCancellation() {
    if (!cancelTarget) return;
    const bookingId = cancelTarget.id;

    setCancellingId(bookingId);
    setError("");
    setNotice("");

    try {
      const res = await api.delete(`/bookings/${bookingId}`);
      const updated = res.data.booking;
      setBookings((prev) =>
        prev.map((item) =>
          item.id === bookingId
            ? {
              ...item,
              status: updated.status,
              cancelledAt: updated.cancelledAt,
            }
            : item
        )
      );
      setCancelTarget(null);
      setNotice(
        `Booking ${updated.reference} was cancelled and the seats have been recovered.`
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setCancellingId("");
    }
  }

  return (
    <main className="bookings-page container">
      <div className="bookings-header">
        <div>
          <span className="gold-kicker">RESERVATIONS &amp; ADMISSION ARCHIVE</span>
          <h1>My Bookings</h1>
        </div>

        <button
          type="button"
          className="gold-outline-button compact-btn"
          onClick={handleRefresh}
          disabled={refreshing}
        >
          <RefreshCw size={14} className={refreshing ? "spin" : ""} />
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="filters" role="tablist" aria-label="Booking status filter">
        {[
          { key: "ALL", label: `All (${counts.ALL})` },
          {
            key: "ACTIVE_HOLDS",
            label: `Active Holds (${counts.ACTIVE_HOLDS})`,
          },
          { key: "CONFIRMED", label: `Confirmed (${counts.CONFIRMED})` },
          { key: "CANCELLED", label: `Cancelled (${counts.CANCELLED})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filter === tab.key}
            className={filter === tab.key ? "filter active" : "filter"}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="info-banner" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bookings-list" aria-hidden="true">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="booking-card skeleton-booking">
              <div className="skeleton-poster small shimmer" />
              <div className="skeleton-copy">
                <div className="skeleton-line wide shimmer" />
                <div className="skeleton-line medium shimmer" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {showActiveHoldsSection && (
            <section className="holds-section" aria-label="Active seat holds">
              <div className="bookings-subsection-head">
                <span className="gold-kicker">PENDING CHECKOUT</span>
                <h2>Active Holds ({activeHolds.length})</h2>
              </div>

              {activeHolds.length === 0 ? (
                <div className="panel empty-state">
                  <Timer size={32} className="muted-icon" />
                  <h3>No active seat holds</h3>
                  <p>
                    Seats you lock during checkout appear here with a live
                    2-minute countdown until confirmed or released.
                  </p>
                  <Link to="/" className="gold-button">
                    Browse Movies
                  </Link>
                </div>
              ) : (
                <div className="bookings-list">
                  {activeHolds.map((hold) => {
                    const remainingMs = Math.max(
                      0,
                      (holdExpiryMap[hold.id] || 0) - nowMs
                    );
                    const isUrgent = remainingMs > 0 && remainingMs <= 30000;
                    const labels = hold.seatLabels || [];

                    return (
                      <article
                        key={hold.id}
                        className="booking-card active-hold-row"
                      >
                        <div className="booking-poster-col">
                          <MoviePoster
                            title={hold.movieTitle}
                            posterUrl={hold.posterUrl}
                            language={hold.language}
                            genre={hold.genre}
                          />
                        </div>

                        <div className="booking-card-main">
                          <div className="booking-card-top">
                            <div>
                              <span className="booking-ref">
                                HOLD · {hold.id.slice(0, 8).toUpperCase()}
                              </span>
                              <h2>{hold.movieTitle}</h2>
                            </div>

                            <div className="hold-status-group">
                              <span className="status-badge status-hold">
                                <Timer size={13} />
                                ACTIVE HOLD
                              </span>
                              <span
                                className={`hold-timer-pill ${
                                  isUrgent ? "urgent" : ""
                                }`}
                                role="timer"
                              >
                                {formatCountdown(remainingMs)}
                              </span>
                            </div>
                          </div>

                          <div className="booking-meta-grid">
                            <div className="booking-meta-item">
                              <MapPin size={14} />
                              <span>
                                {hold.theatreName}
                                {hold.city ? `, ${hold.city}` : ""} ·{" "}
                                {hold.screenName}
                              </span>
                            </div>

                            <div className="booking-meta-item">
                              <Calendar size={14} />
                              <span>
                                {formatShowDate(hold.startTime)} at{" "}
                                {formatShowTime(hold.startTime)}
                              </span>
                            </div>
                          </div>

                          <div className="booking-seats-row">
                            <div className="ticket-seat-chips">
                              {labels.map((label) => (
                                <span key={label} className="seat-chip">
                                  {label}
                                </span>
                              ))}
                            </div>

                            <div className="booking-amount">
                              <small>Amount Due</small>
                              <strong>{formatPrice(hold.totalAmount)}</strong>
                            </div>
                          </div>
                        </div>

                        <div className="booking-card-actions">
                          <button
                            type="button"
                            className="gold-button"
                            disabled={remainingMs <= 0}
                            onClick={() =>
                              navigate(`/shows/${hold.showId}?holdId=${hold.id}`)
                            }
                          >
                            Continue Booking
                            <ArrowRight size={15} />
                          </button>

                          <button
                            type="button"
                            className="danger-button"
                            disabled={cancellingHoldId === hold.id}
                            onClick={() => handleCancelHold(hold)}
                          >
                            <Trash2 size={14} />
                            {cancellingHoldId === hold.id
                              ? "Cancelling..."
                              : "Cancel Hold"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {showBookingsSection && (
            <section className="bookings-history-section">
              {filter === "ALL" && activeHolds.length > 0 && (
                <div className="bookings-subsection-head">
                  <span className="gold-kicker">BOOKING HISTORY</span>
                  <h2>Confirmed &amp; Cancelled Passes ({bookings.length})</h2>
                </div>
              )}

              {filteredBookings.length === 0 ? (
                filter !== "ALL" || activeHolds.length === 0 ? (
                  <div className="panel empty-state">
                    <Ticket size={34} className="muted-icon" />
                    <h3>No bookings found</h3>
                    <p>
                      {filter === "ALL"
                        ? "You haven't booked any screening passes yet. Explore our catalogue to select your seats."
                        : `No ${filter.toLowerCase()} bookings in your archive.`}
                    </p>
                    <Link to="/" className="gold-button">
                      Explore Movies
                    </Link>
                  </div>
                ) : null
              ) : (
                <div className="bookings-list">
                  {filteredBookings.map((booking) => {
                    const isConfirmed = booking.status === "CONFIRMED";
                    const showStarted =
                      new Date(booking.startTime).getTime() <= nowMs;
                    const canCancel = isConfirmed && !showStarted;
                    const seats = booking.seats || [];

                    return (
                      <article key={booking.id} className="booking-card">
                        <div className="booking-poster-col">
                          <MoviePoster
                            title={booking.movieTitle}
                            posterUrl={booking.posterUrl}
                            language={booking.language}
                            genre={booking.genre}
                          />
                        </div>

                        <div className="booking-card-main">
                          <div className="booking-card-top">
                            <div>
                              <span className="booking-ref">
                                {booking.reference}
                              </span>
                              <h2>{booking.movieTitle}</h2>
                            </div>

                            <span
                              className={`status-badge ${
                                isConfirmed
                                  ? "status-confirmed"
                                  : "status-cancelled"
                              }`}
                            >
                              {isConfirmed ? (
                                <CheckCircle2 size={13} />
                              ) : (
                                <XCircle size={13} />
                              )}
                              {booking.status}
                            </span>
                          </div>

                          <div className="booking-meta-grid">
                            <div className="booking-meta-item">
                              <MapPin size={14} />
                              <span>
                                {booking.theatreName}
                                {booking.city ? `, ${booking.city}` : ""} ·{" "}
                                {booking.screenName}
                              </span>
                            </div>

                            <div className="booking-meta-item">
                              <Calendar size={14} />
                              <span>
                                {formatShowDate(booking.startTime)} at{" "}
                                {formatShowTime(booking.startTime)}
                              </span>
                            </div>
                          </div>

                          <div className="booking-seats-row">
                            <div className="ticket-seat-chips">
                              {seats.map((seat) => (
                                <span key={seat.seatLabel} className="seat-chip">
                                  {seat.seatLabel}
                                </span>
                              ))}
                            </div>

                            <div className="booking-amount">
                              <small>Total</small>
                              <strong>{formatPrice(booking.totalAmount)}</strong>
                            </div>
                          </div>

                          {booking.createdAt && (
                            <p className="booking-timestamp">
                              Booked {formatDbTimestamp(booking.createdAt)}
                              {booking.cancelledAt
                                ? ` · Cancelled ${formatDbTimestamp(booking.cancelledAt)}`
                                : ""}
                            </p>
                          )}
                        </div>

                        <div className="booking-card-actions">
                          <button
                            type="button"
                            className="gold-button"
                            onClick={() => setSelectedTicket(booking)}
                          >
                            <QrCode size={15} />
                            View Ticket
                          </button>

                          {canCancel && (
                            <button
                              type="button"
                              className="danger-button"
                              onClick={() => setCancelTarget(booking)}
                            >
                              <Trash2 size={15} />
                              Cancel Booking
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <TicketModal
        booking={selectedTicket}
        onClose={() => setSelectedTicket(null)}
      />

      {cancelTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm booking cancellation"
          onClick={() => !cancellingId && setCancelTarget(null)}
        >
          <div
            className="confirm-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="confirm-dialog-head">
              <div className="confirm-dialog-title">
                <AlertTriangle size={20} className="gold-text" />
                <h3>Cancel Booking?</h3>
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={Boolean(cancellingId)}
                onClick={() => setCancelTarget(null)}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            <p className="confirm-dialog-body">
              Are you sure you want to cancel booking{" "}
              <strong>{cancelTarget.reference}</strong> for{" "}
              <strong>{cancelTarget.movieTitle}</strong>? Your reserved seats (
              {(cancelTarget.seats || []).map((s) => s.seatLabel).join(", ")})
              will immediately return to available inventory.
            </p>

            <div className="confirm-dialog-actions">
              <button
                type="button"
                className="gold-outline-button"
                disabled={Boolean(cancellingId)}
                onClick={() => setCancelTarget(null)}
              >
                Keep Booking
              </button>
              <button
                type="button"
                className="danger-button solid"
                disabled={Boolean(cancellingId)}
                onClick={handleConfirmCancellation}
              >
                {cancellingId ? "Cancelling..." : "Confirm Cancellation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
