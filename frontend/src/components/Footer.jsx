import { Film, Info } from "lucide-react";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <div className="brand-crest small">
            <Film size={16} />
          </div>
          <div>
            <strong className="font-serif">
              Cine<span className="gold-text">Verse</span>
            </strong>
            <p>Private Luxury Screening &amp; Seat Reservation Demo.</p>
          </div>
        </div>

        <div className="footer-disclosures">
          <div className="demo-disclaimer">
            <Info size={14} />
            <span>
              Demonstration platform with simulated showtimes and simulated
              payments. Does not represent actual theatrical availability or real
              ticket sales.
            </span>
          </div>

          <div className="omdb-attribution">
            <span className="omdb-mark" aria-label="OMDb">
              OMDb
            </span>
            <p>
              Movie metadata, IMDb ratings, runtimes, and posters provided by{" "}
              <a
                href="https://www.omdbapi.com/"
                target="_blank"
                rel="noreferrer"
                className="attribution-link"
              >
                OMDb API
              </a>{" "}
              for demonstration purposes.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
