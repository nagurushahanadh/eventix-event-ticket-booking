import { useMemo } from "react";
import { formatPrice } from "../utils/format";

const TIER_LABELS = {
  REGULAR: "Regular",
  PREMIUM: "Premium",
  RECLINER: "Luxury Recliner",
};

function StandardCinemaChair({ seatNumber, isBooked }) {
  return (
    <svg
      viewBox="0 0 44 42"
      className="chair-svg"
      aria-hidden="true"
    >
      {/* Left & Right Armrests */}
      <rect x="2" y="13" width="5.5" height="21" rx="2.5" className="chair-arm" />
      <rect x="36.5" y="13" width="5.5" height="21" rx="2.5" className="chair-arm" />
      {/* Curved Backrest */}
      <path
        d="M8.5 7 C8.5 3.8, 35.5 3.8, 35.5 7 L35.5 22 L8.5 22 Z"
        className="chair-back"
      />
      {/* Seat Cushion */}
      <rect x="7.5" y="20" width="29" height="15" rx="4" className="chair-pan" />
      {/* Seat Number */}
      <text
        x="22"
        y="30.5"
        textAnchor="middle"
        className="chair-number"
      >
        {isBooked ? "×" : seatNumber}
      </text>
    </svg>
  );
}

function ReclinerCinemaChair({ seatNumber, isBooked }) {
  return (
    <svg
      viewBox="0 0 50 48"
      className="chair-svg recliner"
      aria-hidden="true"
    >
      {/* Wide Plush Armrests */}
      <rect x="1.5" y="14" width="6.5" height="24" rx="3" className="chair-arm" />
      <rect x="42" y="14" width="6.5" height="24" rx="3" className="chair-arm" />
      {/* Winged Headrest & Reclining Backrest */}
      <path
        d="M8.5 6 C8.5 2.5, 41.5 2.5, 41.5 6 L40.5 21 L9.5 21 Z"
        className="chair-back"
      />
      <rect x="14" y="4" width="22" height="5.5" rx="2.5" className="chair-headrest" />
      {/* Deep Seat Pan */}
      <rect x="8" y="20" width="34" height="16" rx="4" className="chair-pan" />
      {/* Extended Footrest */}
      <rect x="10.5" y="37.5" width="29" height="7" rx="2.5" className="chair-footrest" />
      {/* Seat Number */}
      <text
        x="25"
        y="31"
        textAnchor="middle"
        className="chair-number"
      >
        {isBooked ? "×" : seatNumber}
      </text>
    </svg>
  );
}

export default function SeatMap({
  seats,
  selectedSeatIds,
  myHoldSeatIds,
  onToggleSeat,
  disabled = false,
}) {
  const rowGroups = useMemo(() => {
    const byRow = new Map();
    for (const seat of seats) {
      if (!byRow.has(seat.row)) {
        byRow.set(seat.row, []);
      }
      byRow.get(seat.row).push(seat);
    }

    return Array.from(byRow.entries())
      .sort(([rowA], [rowB]) => rowA.localeCompare(rowB))
      .map(([row, rowSeats]) => {
        const sortedSeats = [...rowSeats].sort(
          (a, b) => a.seatNumber - b.seatNumber
        );
        const primaryType = sortedSeats[0]?.type || "REGULAR";
        const primaryPrice = sortedSeats[0]?.price || 0;
        return { row, seats: sortedSeats, type: primaryType, price: primaryPrice };
      });
  }, [seats]);

  const selectedSet = useMemo(
    () => new Set(selectedSeatIds),
    [selectedSeatIds]
  );
  const myHoldSet = useMemo(() => new Set(myHoldSeatIds), [myHoldSeatIds]);

  return (
    <div className="seatmap-wrapper">
      <div className="cinema-screen-wrap" aria-hidden="true">
        <div className="cinema-screen" />
        <div className="cinema-screen-wash" />
        <span className="cinema-screen-label">SCREEN THIS WAY</span>
      </div>

      <div className="seat-grid-scroll">
        <div
          className="seat-rows"
          role="group"
          aria-label="60-seat auditorium layout"
        >
          {rowGroups.map((group, index) => {
            const prevType = index > 0 ? rowGroups[index - 1].type : null;
            const showTierHeader = group.type !== prevType;
            const leftSeats = group.seats.slice(0, 5);
            const rightSeats = group.seats.slice(5);

            return (
              <div key={group.row} className="seat-row-block">
                {showTierHeader && (
                  <div className="tier-divider">
                    <span>
                      {TIER_LABELS[group.type] || group.type} ·{" "}
                      {formatPrice(group.price)}
                    </span>
                  </div>
                )}

                <div className="seat-row">
                  <span className="row-label" aria-hidden="true">
                    {group.row}
                  </span>

                  <div className="seat-cluster">
                    {leftSeats.map((seat) => renderSeatButton(seat))}
                  </div>

                  <div className="seat-aisle" aria-hidden="true">
                    <span className="aisle-line" />
                  </div>

                  <div className="seat-cluster">
                    {rightSeats.map((seat) => renderSeatButton(seat))}
                  </div>

                  <span className="row-label" aria-hidden="true">
                    {group.row}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="seat-legend" aria-label="Seat status legend">
        <div className="legend-item">
          <span className="legend-swatch available" />
          Available
        </div>
        <div className="legend-item">
          <span className="legend-swatch selected" />
          Selected
        </div>
        <div className="legend-item">
          <span className="legend-swatch held" />
          Held
        </div>
        <div className="legend-item">
          <span className="legend-swatch booked" />
          Booked (×)
        </div>
        <div className="legend-item">
          <span className="legend-swatch recliner" />
          Recliner (Row F)
        </div>
      </div>
    </div>
  );

  function renderSeatButton(seat) {
    const isMine = myHoldSet.has(seat.id);
    const isSelected = selectedSet.has(seat.id);
    const isRecliner = seat.type === "RECLINER";
    const isBooked = seat.status === "BOOKED";

    let visualState = "available";
    let statusText = "Available";
    let isClickable = seat.status === "AVAILABLE" && !disabled;

    if (isMine) {
      visualState = "your-hold";
      statusText = "Reserved by you";
      isClickable = false;
    } else if (isBooked) {
      visualState = "booked";
      statusText = "Booked (Unavailable)";
      isClickable = false;
    } else if (seat.status === "HELD") {
      visualState = "held";
      statusText = "Held by another guest";
      isClickable = false;
    } else if (isSelected) {
      visualState = "selected";
      statusText = "Selected";
    }

    const tierClass = `tier-${(seat.type || "REGULAR").toLowerCase()}`;

    return (
      <button
        key={seat.id}
        type="button"
        disabled={!isClickable}
        onClick={() => isClickable && onToggleSeat(seat)}
        aria-pressed={isSelected || isMine}
        aria-label={`Seat ${seat.seatLabel}, ${TIER_LABELS[seat.type] || seat.type}, ${formatPrice(seat.price)}, ${statusText}`}
        title={`${seat.seatLabel} · ${TIER_LABELS[seat.type] || seat.type} (${formatPrice(seat.price)}) · ${statusText}`}
        className={`cinema-seat-btn ${visualState} ${tierClass}`}
      >
        {isRecliner ? (
          <ReclinerCinemaChair
            seatNumber={seat.seatNumber}
            isBooked={isBooked}
          />
        ) : (
          <StandardCinemaChair
            seatNumber={seat.seatNumber}
            isBooked={isBooked}
          />
        )}
      </button>
    );
  }
}
