import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Info,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Timer,
  Wallet,
} from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { MoviePoster } from "../components/MovieArtwork";
import SeatMap from "../components/SeatMap";
import { DigitalTicketCard } from "../components/TicketModal";
import { useAuth } from "../context/AuthContext";
import api, { getErrorMessage } from "../services/api";
import {
  formatPrice,
  formatShowDate,
  formatShowTime,
} from "../utils/format";
import {
  formatCountdown,
  getNormalizedHoldExpiryMs,
} from "../utils/time";

const MAX_SEATS = 10;
const HOLD_DURATION_MS = 120000;
const POLL_INTERVAL_MS = 10000;

const PAYMENT_METHODS = [
  { id: "UPI", label: "Simulated UPI", icon: Smartphone },
  { id: "CARD", label: "Simulated Card", icon: CreditCard },
  { id: "WALLET", label: "Demo Wallet", icon: Wallet },
];

function generateIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cv-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function SeatBooking() {
  const { id: showId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const resumeHoldIdParam = searchParams.get("holdId") || "";
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [show, setShow] = useState(null);
  const [seats, setSeats] = useState([]);
  const [counts, setCounts] = useState({
    capacity: 60,
    available: 0,
    held: 0,
    booked: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [selectedSeatIds, setSelectedSeatIds] = useState([]);
  const [activeHold, setActiveHold] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [expiresAtMs, setExpiresAtMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [holding, setHolding] = useState(false);
  const [cancellingHold, setCancellingHold] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("UPI");

  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [reusedIdempotency, setReusedIdempotency] = useState(false);

  const expiryHandledRef = useRef(false);
  const holdStorageKey = `cineverse_active_hold_${showId}`;
  const pendingSeatsKey = `cineverse_pending_seats_${showId}`;

  const fetchSeats = useCallback(async () => {
    try {
      const res = await api.get(`/shows/${showId}/seats`);
      const data = res.data;
      setShow(data.show);
      setSeats(data.seats || []);
      setCounts({
        capacity: data.capacity ?? 60,
        available: data.available ?? 0,
        held: data.held ?? 0,
        booked: data.booked ?? 0,
      });

      setSelectedSeatIds((prev) => {
        if (prev.length === 0) return prev;
        const availableSet = new Set(
          (data.seats || [])
            .filter((s) => s.status === "AVAILABLE")
            .map((s) => s.id)
        );
        const next = prev.filter((seatId) => availableSet.has(seatId));
        if (next.length < prev.length) {
          setNotice(
            "Some selected seats were taken and removed from your selection."
          );
        }
        return next;
      });

      setError("");
    } finally {
      setLoading(false);
    }
  }, [showId]);

  async function handleManualRefresh() {
    setRefreshing(true);
    try {
      await fetchSeats();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function initSeats() {
      try {
        await fetchSeats();
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      }
    }

    initSeats();

    const intervalId = setInterval(() => {
      if (!document.hidden && !confirmedBooking) {
        fetchSeats().catch(() => {});
      }
    }, POLL_INTERVAL_MS);

    function handleVisibility() {
      if (!document.hidden && !confirmedBooking) {
        fetchSeats().catch(() => {});
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      active = false;
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchSeats, confirmedBooking]);

  useEffect(() => {
    if (authLoading || !user || confirmedBooking) return;

    let cancelled = false;

    async function restoreState() {
      try {
        let targetHoldId = resumeHoldIdParam;
        let savedHoldMeta = null;

        const rawHold = sessionStorage.getItem(holdStorageKey);
        if (rawHold) {
          const parsed = JSON.parse(rawHold);
          if (parsed?.userId === user.id && parsed?.holdId) {
            savedHoldMeta = parsed;
            if (!targetHoldId) {
              targetHoldId = parsed.holdId;
            }
          }
        }

        if (targetHoldId) {
          try {
            const res = await api.get(`/holds/${targetHoldId}`);
            if (cancelled) return;
            const serverHold = res.data.hold;
            const normalizedExpiry = getNormalizedHoldExpiryMs(serverHold);

            if (
              serverHold.status === "ACTIVE" &&
              serverHold.showId === showId &&
              normalizedExpiry > Date.now()
            ) {
              const idemKeyStorage = `cineverse_idem_${serverHold.id}`;
              let persistedKey = sessionStorage.getItem(idemKeyStorage);
              if (!persistedKey) {
                persistedKey =
                  savedHoldMeta?.holdId === serverHold.id &&
                  savedHoldMeta?.idempotencyKey
                    ? savedHoldMeta.idempotencyKey
                    : generateIdempotencyKey();
                sessionStorage.setItem(idemKeyStorage, persistedKey);
              }

              const seatIds =
                serverHold.seatIds?.length > 0
                  ? serverHold.seatIds
                  : savedHoldMeta?.seatIds || [];
              const seatLabels =
                serverHold.seatLabels?.length > 0
                  ? serverHold.seatLabels
                  : savedHoldMeta?.seatLabels || [];
              const totalAmount =
                serverHold.totalAmount || savedHoldMeta?.totalAmount || 0;

              expiryHandledRef.current = false;
              setActiveHold({
                ...serverHold,
                seatIds,
                seatLabels,
                totalAmount,
              });
              setIdempotencyKey(persistedKey);
              setExpiresAtMs(normalizedExpiry);
              setNowMs(Date.now());
              setSelectedSeatIds([]);
              return;
            }

            sessionStorage.removeItem(holdStorageKey);
            if (resumeHoldIdParam) {
              setSearchParams({}, { replace: true });
            }
            if (serverHold.status === "EXPIRED") {
              setNotice(
                "Your previous 2-minute reservation expired and seats were returned to inventory."
              );
            } else if (serverHold.status === "CANCELLED") {
              setNotice("That reservation was already cancelled.");
            }
          } catch {
            sessionStorage.removeItem(holdStorageKey);
            if (resumeHoldIdParam) {
              setSearchParams({}, { replace: true });
              setNotice(
                "Reservation could not be resumed (expired or unavailable)."
              );
            }
          }
        }

        const rawPending = sessionStorage.getItem(pendingSeatsKey);
        if (rawPending) {
          sessionStorage.removeItem(pendingSeatsKey);
          const pendingIds = JSON.parse(rawPending);
          if (Array.isArray(pendingIds) && pendingIds.length > 0) {
            setSelectedSeatIds(pendingIds.slice(0, MAX_SEATS));
          }
        }
      } catch {
        // Ignore invalid sessionStorage data
      }
    }

    restoreState();
    return () => {
      cancelled = true;
    };
  }, [
    authLoading,
    user,
    showId,
    resumeHoldIdParam,
    setSearchParams,
    holdStorageKey,
    pendingSeatsKey,
    confirmedBooking,
  ]);

  useEffect(() => {
    if (!activeHold || !expiresAtMs) return;

    const timerId = setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      if (current >= expiresAtMs && !expiryHandledRef.current) {
        expiryHandledRef.current = true;
        sessionStorage.removeItem(holdStorageKey);
        setActiveHold(null);
        setIdempotencyKey("");
        setExpiresAtMs(0);
        setNotice(
          "Your 2-minute reservation expired. Any unconfirmed seats have been released."
        );
        fetchSeats().catch(() => {});
        setTimeout(() => {
          fetchSeats().catch(() => {});
        }, 5200);
      }
    }, 250);

    return () => clearInterval(timerId);
  }, [activeHold, expiresAtMs, holdStorageKey, fetchSeats]);

  const seatMapById = useMemo(() => {
    const map = new Map();
    for (const s of seats) {
      map.set(s.id, s);
    }
    return map;
  }, [seats]);

  const selectedSeats = useMemo(() => {
    return selectedSeatIds
      .map((id) => seatMapById.get(id))
      .filter(Boolean)
      .sort((a, b) => a.seatLabel.localeCompare(b.seatLabel));
  }, [selectedSeatIds, seatMapById]);

  const selectedTotal = useMemo(() => {
    return selectedSeats.reduce((sum, s) => sum + Number(s.price || 0), 0);
  }, [selectedSeats]);

  const myHoldSeatIds = useMemo(() => {
    return activeHold?.seatIds || [];
  }, [activeHold]);

  const heldSeatDetails = useMemo(() => {
    if (!activeHold) return [];
    if (activeHold.seats?.length > 0) {
      return [...activeHold.seats].sort((a, b) =>
        a.seatLabel.localeCompare(b.seatLabel)
      );
    }
    const fromGrid = myHoldSeatIds
      .map((id) => seatMapById.get(id))
      .filter(Boolean);
    if (fromGrid.length > 0) {
      return fromGrid.sort((a, b) => a.seatLabel.localeCompare(b.seatLabel));
    }
    return (activeHold.seatLabels || []).map((label) => ({
      id: label,
      seatLabel: label,
    }));
  }, [activeHold, myHoldSeatIds, seatMapById]);

  const tierBreakdown = useMemo(() => {
    const list = activeHold ? heldSeatDetails : selectedSeats;
    const grouped = new Map();
    for (const seat of list) {
      const type = seat.type || "REGULAR";
      const price = Number(seat.price || 0);
      if (!grouped.has(type)) {
        grouped.set(type, { type, count: 0, unitPrice: price, subtotal: 0 });
      }
      const entry = grouped.get(type);
      entry.count += 1;
      entry.subtotal += price;
    }
    return Array.from(grouped.values());
  }, [activeHold, heldSeatDetails, selectedSeats]);

  const remainingMs = activeHold ? Math.max(0, expiresAtMs - nowMs) : 0;
  const progressPct = activeHold
    ? Math.min(100, Math.max(0, (remainingMs / HOLD_DURATION_MS) * 100))
    : 0;
  const isUrgent = Boolean(activeHold) && remainingMs > 0 && remainingMs <= 30000;

  function handleToggleSeat(seat) {
    if (activeHold || confirmedBooking) return;
    setNotice("");
    setError("");

    setSelectedSeatIds((prev) => {
      if (prev.includes(seat.id)) {
        return prev.filter((id) => id !== seat.id);
      }
      if (prev.length >= MAX_SEATS) {
        setNotice(`You can select a maximum of ${MAX_SEATS} seats per booking.`);
        return prev;
      }
      return [...prev, seat.id];
    });
  }

  async function handleCreateHold() {
    if (selectedSeats.length === 0) return;

    if (!user) {
      try {
        sessionStorage.setItem(
          pendingSeatsKey,
          JSON.stringify(selectedSeats.map((s) => s.id))
        );
      } catch {
        // Ignore storage errors
      }
      navigate("/login", {
        state: { from: `/shows/${showId}` },
      });
      return;
    }

    setHolding(true);
    setError("");
    setNotice("");

    try {
      const seatIdsToHold = selectedSeats.map((s) => s.id);
      const seatLabelsToHold = selectedSeats.map((s) => s.seatLabel);
      const response = await api.post("/holds", {
        showId,
        seatIds: seatIdsToHold,
      });

      const hold = response.data.hold;
      const clientNow = Date.now();
      const normalizedExpiry = getNormalizedHoldExpiryMs(hold, clientNow);
      const newKey = generateIdempotencyKey();

      expiryHandledRef.current = false;
      setActiveHold({
        ...hold,
        seatIds: hold.seatIds || seatIdsToHold,
        seatLabels: seatLabelsToHold,
      });
      setIdempotencyKey(newKey);
      setExpiresAtMs(normalizedExpiry);
      setNowMs(clientNow);
      setSelectedSeatIds([]);

      try {
        sessionStorage.setItem(`cineverse_idem_${hold.id}`, newKey);
        sessionStorage.setItem(
          holdStorageKey,
          JSON.stringify({
            holdId: hold.id,
            userId: user.id,
            showId,
            seatIds: hold.seatIds || seatIdsToHold,
            seatLabels: seatLabelsToHold,
            totalAmount: hold.totalAmount,
            idempotencyKey: newKey,
          })
        );
      } catch {
        // Ignore storage errors
      }

      fetchSeats().catch(() => {});
    } catch (err) {
      setError(getErrorMessage(err));
      fetchSeats().catch(() => {});
    } finally {
      setHolding(false);
    }
  }

  async function handleCancelHold() {
    if (!activeHold) return;
    setCancellingHold(true);
    setError("");

    try {
      await api.delete(`/holds/${activeHold.id}`);
      sessionStorage.removeItem(holdStorageKey);
      sessionStorage.removeItem(`cineverse_idem_${activeHold.id}`);
      if (resumeHoldIdParam) {
        setSearchParams({}, { replace: true });
      }
      setActiveHold(null);
      setIdempotencyKey("");
      setExpiresAtMs(0);
      setNotice("Reservation cancelled and seats released.");
      await fetchSeats();
    } catch (err) {
      const msg = getErrorMessage(err);
      setError(msg);
      if (err.response?.status === 409 || err.response?.status === 404) {
        sessionStorage.removeItem(holdStorageKey);
        setActiveHold(null);
        setIdempotencyKey("");
        setExpiresAtMs(0);
        await fetchSeats();
      }
    } finally {
      setCancellingHold(false);
    }
  }

  async function handleConfirmBooking() {
    if (!activeHold || confirming) return;
    if (remainingMs <= 0) {
      setError("Reservation has expired. Please select your seats again.");
      return;
    }

    const requestKey = idempotencyKey || generateIdempotencyKey();
    if (!idempotencyKey) {
      setIdempotencyKey(requestKey);
    }

    setConfirming(true);
    setError("");
    setNotice("");

    try {
      const res = await api.post(
        "/bookings/confirm",
        { holdId: activeHold.id },
        {
          headers: {
            "Idempotency-Key": requestKey,
          },
        }
      );

      const rawBooking = res.data.booking;
      setReusedIdempotency(Boolean(res.data.reused));

      const heldSeats =
        activeHold.seats?.length > 0 ? activeHold.seats : heldSeatDetails;

      let enrichedBooking = {
        ...rawBooking,
        movieId: show?.movieId,
        movieTitle: show?.movieTitle,
        posterUrl: show?.posterUrl,
        language: show?.language,
        genre: show?.genre,
        theatreName: show?.theatreName,
        city: show?.city,
        screenName: show?.screenName,
        startTime: show?.startTime,
        seats: heldSeats.map((s) => ({
          seatLabel: s.seatLabel,
          price: s.price || 0,
        })),
      };

      try {
        const listRes = await api.get("/bookings");
        const matched = (listRes.data.bookings || []).find(
          (b) => b.id === rawBooking.id
        );
        if (matched) {
          enrichedBooking = matched;
        }
      } catch {
        // Fallback already includes movie artwork & show metadata
      }

      sessionStorage.removeItem(holdStorageKey);
      sessionStorage.removeItem(`cineverse_idem_${activeHold.id}`);
      if (resumeHoldIdParam) {
        setSearchParams({}, { replace: true });
      }
      setActiveHold(null);
      setExpiresAtMs(0);
      setConfirmedBooking(enrichedBooking);
      fetchSeats().catch(() => {});
    } catch (err) {
      setError(getErrorMessage(err));
      if (err.response?.status === 409) {
        try {
          const check = await api.get(`/holds/${activeHold.id}`);
          if (check.data.hold?.status !== "ACTIVE") {
            sessionStorage.removeItem(holdStorageKey);
            setActiveHold(null);
            setExpiresAtMs(0);
            fetchSeats().catch(() => {});
          }
        } catch {
          // Ignore follow-up check error
        }
      }
    } finally {
      setConfirming(false);
    }
  }

  if (loading) {
    return (
      <main className="container page-section">
        <div className="empty-state">Preparing 60-seat auditorium...</div>
      </main>
    );
  }

  if (error && !show) {
    return (
      <main className="container page-section">
        <div className="error-message">{error}</div>
        <Link to="/" className="gold-outline-button">
          <ArrowLeft size={16} />
          Back to Movies
        </Link>
      </main>
    );
  }

  return (
    <main className="booking-page-shell">
      <div className="booking-page container">
        <div className="booking-topbar">
          <div className="booking-movie-header">
            <div className="booking-thumb">
              <MoviePoster
                title={show?.movieTitle}
                posterUrl={show?.posterUrl}
                language={show?.language}
                genre={show?.genre}
              />
            </div>

            <div>
              <Link
                to={show?.movieId ? `/movies/${show.movieId}` : "/"}
                className="back-link"
              >
                <ArrowLeft size={14} />
                Back to Showtimes
              </Link>

              <h1>{show?.movieTitle}</h1>

              <div className="booking-show-pills">
                <span>
                  <MapPin size={13} />
                  {show?.theatreName}
                  {show?.city ? `, ${show.city}` : ""} · {show?.screenName}
                </span>
                <span>
                  <Calendar size={13} />
                  {formatShowDate(show?.startTime)} ·{" "}
                  {formatShowTime(show?.startTime)}
                </span>
              </div>
            </div>
          </div>

          <div className="live-status-bar">
            <span className="live-badge">
              <span className="live-dot" />
              Live Inventory
            </span>
            <span className="capacity-chip">
              <strong>{counts.available}</strong> / {counts.capacity} open
            </span>
            <button
              type="button"
              className="gold-outline-button compact-btn"
              onClick={handleManualRefresh}
              disabled={refreshing}
            >
              <RefreshCw size={14} className={refreshing ? "spin" : ""} />
              Sync
            </button>
          </div>
        </div>

        {notice && (
          <div className="info-banner" role="status">
            <AlertTriangle size={16} />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}

        {confirmedBooking ? (
          <section className="confirmed-stage">
            <div className="confirmed-banner">
              <CheckCircle2 size={24} />
              <div>
                <h2>
                  {reusedIdempotency
                    ? "Booking Confirmed (Idempotent Replay Safe)"
                    : "Reservation Confirmed"}
                </h2>
                <p>
                  Your demonstration admission pass for{" "}
                  {confirmedBooking.movieTitle} is ready below.
                </p>
              </div>
            </div>

            <DigitalTicketCard booking={confirmedBooking} />

            <div className="confirmed-footer-actions">
              <Link to="/bookings" className="gold-button">
                <Ticket size={17} />
                View My Bookings
              </Link>
              <Link to="/" className="gold-outline-button">
                Return to Movies
              </Link>
            </div>
          </section>
        ) : activeHold ? (
          <section
            className="luxury-checkout-grid"
            aria-label="Checkout and reservation confirmation"
          >
            <div className="checkout-left-panel">
              <span className="gold-kicker">RESERVED SCREENING DETAILS</span>

              <div className="checkout-feature-card">
                <div className="checkout-poster-large">
                  <MoviePoster
                    title={show?.movieTitle}
                    posterUrl={show?.posterUrl}
                    language={show?.language}
                    genre={show?.genre}
                  />
                </div>

                <div className="checkout-feature-info">
                  <h2>{show?.movieTitle}</h2>
                  <p className="checkout-meta-line">
                    <MapPin size={15} />
                    <span>
                      {show?.theatreName}
                      {show?.city ? `, ${show.city}` : ""} · {show?.screenName}
                    </span>
                  </p>
                  <p className="checkout-meta-line">
                    <Calendar size={15} />
                    <span>
                      {formatShowDate(show?.startTime)} ·{" "}
                      {formatShowTime(show?.startTime)}
                    </span>
                  </p>

                  <div className="checkout-seats-block">
                    <small>
                      Selected Seats ({heldSeatDetails.length})
                    </small>
                    <div className="ticket-seat-chips">
                      {heldSeatDetails.map((seat) => (
                        <span key={seat.id} className="seat-chip">
                          {seat.seatLabel}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="checkout-right-panel">
              <div
                className={`countdown-box ${isUrgent ? "urgent" : ""}`}
                role="timer"
                aria-live="polite"
              >
                <div className="countdown-top">
                  <span className="countdown-label">
                    <Timer size={16} />
                    Reservation Countdown
                  </span>
                  <strong className="countdown-clock">
                    {formatCountdown(remainingMs)}
                  </strong>
                </div>

                <div className="countdown-track">
                  <div
                    className="countdown-fill"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="checkout-breakdown-card">
                <div className="breakdown-row">
                  <span>Ticket Quantity</span>
                  <span>
                    {heldSeatDetails.length} ticket
                    {heldSeatDetails.length === 1 ? "" : "s"}
                  </span>
                </div>

                {tierBreakdown.map((tier) => (
                  <div key={tier.type} className="breakdown-row">
                    <span>
                      {tier.type} × {tier.count}
                      {tier.unitPrice ? ` (${formatPrice(tier.unitPrice)})` : ""}
                    </span>
                    <span>
                      {tier.subtotal ? formatPrice(tier.subtotal) : "Locked"}
                    </span>
                  </div>
                ))}

                <div className="summary-total">
                  <span>Total Amount</span>
                  <strong>{formatPrice(activeHold.totalAmount)}</strong>
                </div>
              </div>

              <div className="payment-methods">
                <span className="payment-label">Simulated Payment Method</span>
                <div className="payment-options">
                  {PAYMENT_METHODS.map((method) => {
                    const Icon = method.icon;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        className={
                          paymentMethod === method.id
                            ? "payment-option active"
                            : "payment-option"
                        }
                        onClick={() => setPaymentMethod(method.id)}
                        disabled={confirming}
                      >
                        <Icon size={15} />
                        <span>{method.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="simulated-pay-notice">
                <Info size={15} />
                <span>
                  Simulated payment only — no real payment is processed and no
                  real theatre ticket is sold.
                </span>
              </div>

              <div className="idempotency-note" title={idempotencyKey}>
                <Lock size={13} />
                <span>
                  Idempotency Key:{" "}
                  <code>{idempotencyKey.slice(0, 12)}...</code>
                </span>
              </div>

              <button
                type="button"
                className="gold-button checkout-cta"
                disabled={confirming || remainingMs <= 0}
                onClick={handleConfirmBooking}
              >
                <CheckCircle2 size={17} />
                {confirming
                  ? "Confirming Booking..."
                  : `Confirm Booking · ${formatPrice(activeHold.totalAmount)}`}
              </button>

              <button
                type="button"
                className="gold-outline-button release-hold-btn"
                disabled={cancellingHold || confirming}
                onClick={handleCancelHold}
              >
                {cancellingHold
                  ? "Cancelling Reservation..."
                  : "Cancel Reservation"}
              </button>
            </div>
          </section>
        ) : (
          <div className="booking-workspace">
            <section className="auditorium-panel">
              <div className="auditorium-stats">
                <span>Available: {counts.available}</span>
                <span>Held: {counts.held}</span>
                <span>Booked: {counts.booked}</span>
                <span>Limit: {MAX_SEATS} seats</span>
              </div>

              <SeatMap
                seats={seats}
                selectedSeatIds={selectedSeatIds}
                myHoldSeatIds={myHoldSeatIds}
                onToggleSeat={handleToggleSeat}
                disabled={holding || confirming}
              />
            </section>

            <aside className="checkout-sidebar">
              <div className="summary-card">
                <div className="summary-movie-mini">
                  <div className="summary-mini-poster">
                    <MoviePoster
                      title={show?.movieTitle}
                      posterUrl={show?.posterUrl}
                      language={show?.language}
                      genre={show?.genre}
                    />
                  </div>
                  <div className="summary-mini-meta">
                    <span className="gold-kicker">BOOKING SUMMARY</span>
                    <h2>{show?.movieTitle}</h2>
                    <small>
                      {show?.theatreName} · {show?.screenName}
                    </small>
                    <small>
                      {formatShowDate(show?.startTime)} ·{" "}
                      {formatShowTime(show?.startTime)}
                    </small>
                  </div>
                </div>

                {selectedSeats.length === 0 ? (
                  <div className="checkout-empty">
                    <Sparkles size={22} />
                    <p>
                      Select available chairs from rows A–F on the auditorium
                      plan to lock them for 2 minutes.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="selected-seat-chips-box">
                      <small>Selected Seats ({selectedSeats.length})</small>
                      <div className="ticket-seat-chips">
                        {selectedSeats.map((s) => (
                          <span key={s.id} className="seat-chip">
                            {s.seatLabel}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="price-breakdown">
                      {tierBreakdown.map((tier) => (
                        <div key={tier.type} className="breakdown-row">
                          <span>
                            {tier.type} × {tier.count} (
                            {formatPrice(tier.unitPrice)})
                          </span>
                          <span>{formatPrice(tier.subtotal)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="summary-total">
                      <span>Total ({selectedSeats.length} seats)</span>
                      <strong>{formatPrice(selectedTotal)}</strong>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  className="gold-button checkout-cta"
                  disabled={selectedSeats.length === 0 || holding}
                  onClick={handleCreateHold}
                >
                  <Clock size={17} />
                  {holding
                    ? "Locking Seats..."
                    : user
                      ? "Proceed to Checkout (2 min hold)"
                      : "Sign In to Lock Seats"}
                </button>

                <p className="checkout-footnote">
                  <ShieldCheck size={14} />
                  Seats lock exclusively on the server for 120 seconds during
                  checkout.
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
