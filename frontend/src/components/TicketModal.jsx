import { QRCodeSVG } from "qrcode.react";
import {
  Calendar,
  CheckCircle2,
  Film,
  Info,
  MapPin,
  Printer,
  Ticket,
  X,
  XCircle,
} from "lucide-react";

import { MoviePoster } from "./MovieArtwork";
import {
  formatPrice,
  formatShowDate,
  formatShowTime,
} from "../utils/format";

export function DigitalTicketCard({ booking, showActions = true, onClose }) {
  if (!booking) return null;

  const isConfirmed = booking.status === "CONFIRMED";
  const seatLabels = (booking.seats || []).map((s) =>
    typeof s === "string" ? s : s.seatLabel
  );

  const qrPayload = JSON.stringify({
    platform: "CineVerse Demo",
    reference: booking.reference,
    movie: booking.movieTitle,
    theatre: booking.theatreName,
    screen: booking.screenName,
    showtime: booking.startTime,
    seats: seatLabels,
    status: booking.status,
  });

  return (
    <div className="ticket-pass">
      <div className="ticket-pass-head">
        <div className="ticket-brand-row">
          <div className="ticket-logo">
            <div className="brand-crest small">
              <Film size={15} />
            </div>
            <span className="font-serif">
              Cine<span className="gold-text">Verse</span>
            </span>
          </div>
          <span className="ticket-demo-pill">DEMONSTRATION PASS</span>
        </div>

        <div className="ticket-head-right">
          <span
            className={`status-badge ${
              isConfirmed ? "status-confirmed" : "status-cancelled"
            }`}
          >
            {isConfirmed ? (
              <CheckCircle2 size={13} />
            ) : (
              <XCircle size={13} />
            )}
            {booking.status}
          </span>

          {onClose && (
            <button
              type="button"
              className="icon-button ticket-close-btn"
              onClick={onClose}
              aria-label="Close ticket"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      <div className="ticket-pass-body">
        <div className="ticket-left-column">
          <div className="ticket-movie-strip">
            <div className="ticket-poster-thumb">
              <MoviePoster
                title={booking.movieTitle}
                posterUrl={booking.posterUrl}
                language={booking.language}
                genre={booking.genre}
              />
            </div>
            <div>
              <span className="gold-kicker">ADMIT {seatLabels.length}</span>
              <h3>{booking.movieTitle || "Cinema Ticket"}</h3>
              {booking.language && (
                <small className="ticket-lang">
                  {booking.language}
                  {booking.genre ? ` · ${booking.genre}` : ""}
                </small>
              )}
            </div>
          </div>

          <div className="ticket-details-panel">
            <div className="ticket-detail-row">
              <MapPin size={15} />
              <div>
                <small>Theatre &amp; Screen</small>
                <strong>
                  {booking.theatreName || "CineVerse Multiplex"} ·{" "}
                  {booking.screenName || "Screen"}
                </strong>
              </div>
            </div>

            <div className="ticket-detail-row">
              <Calendar size={15} />
              <div>
                <small>Show Date &amp; Time</small>
                <strong>
                  {formatShowDate(booking.startTime)} ·{" "}
                  {formatShowTime(booking.startTime)}
                </strong>
              </div>
            </div>

            <div className="ticket-detail-row">
              <Ticket size={15} />
              <div>
                <small>Seat Numbers</small>
                <div className="ticket-seat-chips">
                  {seatLabels.map((label) => (
                    <span key={label} className="seat-chip">
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="ticket-total-row">
              <span>Total Amount (Simulated)</span>
              <strong>{formatPrice(booking.totalAmount)}</strong>
            </div>
          </div>
        </div>

        <div className="ticket-perforation" aria-hidden="true">
          <span className="notch top" />
          <span className="perforation-line" />
          <span className="notch bottom" />
        </div>

        <div className="ticket-qr-panel">
          <div className="qr-frame">
            <QRCodeSVG
              value={qrPayload}
              size={148}
              bgColor="#ffffff"
              fgColor="#080808"
              level="M"
              includeMargin={false}
            />
          </div>
          <span className="ticket-ref-label">BOOKING REFERENCE</span>
          <strong className="ticket-ref-code">{booking.reference}</strong>
          <p className="ticket-qr-disclaimer">
            <Info size={12} />
            Demonstration ticket — not valid for real cinema entry.
          </p>
        </div>
      </div>

      {showActions && (
        <div className="ticket-pass-actions">
          <button
            type="button"
            className="gold-button"
            onClick={() => window.print()}
          >
            <Printer size={15} />
            Print / Save as PDF
          </button>
        </div>
      )}
    </div>
  );
}

export default function TicketModal({ booking, onClose }) {
  if (!booking) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Digital Admission Pass"
      onClick={onClose}
    >
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <DigitalTicketCard booking={booking} onClose={onClose} />
      </div>
    </div>
  );
}
