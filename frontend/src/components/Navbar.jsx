import { useState } from "react";
import {
  Clapperboard,
  Film,
  LogOut,
  MapPin,
  Menu,
  Search,
  Ticket,
  UserRound,
  X,
} from "lucide-react";
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { useAuth } from "../context/AuthContext";

const SUPPORTED_LOCATIONS = ["Kadapa · Multiplex"];

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCity, setSelectedCity] = useState(SUPPORTED_LOCATIONS[0]);

  const isOrganiser =
    user && (user.role === "ORGANISER" || user.role === "ADMIN");

  function handleLogout() {
    logout();
    setMobileOpen(false);
    navigate("/");
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    setMobileOpen(false);
    navigate(trimmed ? `/?q=${encodeURIComponent(trimmed)}#catalogue` : "/#catalogue");
  }

  function handleMoviesNavClick(event) {
    setMobileOpen(false);
    if (location.pathname === "/") {
      event.preventDefault();
      const target = document.getElementById("now-showing");
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
      }
    }
  }

  return (
    <header className="navbar">
      <div className="nav-container">
        <Link to="/" className="brand" onClick={() => setMobileOpen(false)}>
          <div className="brand-crest">
            <Film size={19} />
          </div>

          <span className="brand-wordmark">
            Cine<span className="gold-text">Verse</span>
          </span>

          <span className="demo-tag">DEMO</span>
        </Link>

        <nav className="nav-links" aria-label="Primary navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) => (isActive ? "nav-active" : "")}
          >
            Home
          </NavLink>

          <Link to="/#now-showing" onClick={handleMoviesNavClick}>
            Movies
          </Link>

          {user && (
            <NavLink
              to="/bookings"
              className={({ isActive }) => (isActive ? "nav-active" : "")}
            >
              <Ticket size={15} />
              My Bookings
            </NavLink>
          )}

          {isOrganiser && (
            <NavLink
              to="/organiser"
              className={({ isActive }) => (isActive ? "nav-active" : "")}
            >
              <Clapperboard size={15} />
              Organiser
            </NavLink>
          )}
        </nav>

        <div className="nav-actions">
          <div className={`nav-search-shell ${searchOpen ? "expanded" : ""}`}>
            {searchOpen && (
              <form onSubmit={handleSearchSubmit} className="nav-search-form">
                <input
                  type="search"
                  placeholder="Search films..."
                  aria-label="Search movies from navigation"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                />
              </form>
            )}
            <button
              type="button"
              className="icon-button"
              onClick={() => setSearchOpen((prev) => !prev)}
              aria-label={searchOpen ? "Close movie search" : "Open movie search"}
              aria-expanded={searchOpen}
            >
              {searchOpen ? <X size={17} /> : <Search size={17} />}
            </button>
          </div>

          <div className="location-select-wrap">
            <MapPin size={14} />
            <select
              aria-label="Select cinema location"
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
            >
              {SUPPORTED_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          {user ? (
            <>
              <Link
                to="/bookings"
                className="mobile-bookings-pill"
                aria-label="My Bookings"
              >
                <Ticket size={14} />
                <span>Bookings</span>
              </Link>

              <span className="user-profile-pill" title={user.email}>
                <UserRound size={15} />
                <span>{user.name.split(" ")[0]}</span>
                {isOrganiser && <small className="role-chip">ORG</small>}
              </span>

              <button
                type="button"
                className="icon-button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <Link to="/login" className="gold-button nav-signin-btn">
              Sign In
            </Link>
          )}

          <button
            type="button"
            className="icon-button mobile-menu-btn"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav className="mobile-drawer" aria-label="Mobile navigation">
          <form onSubmit={handleSearchSubmit} className="mobile-search-form">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search movies..."
              aria-label="Search movies"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </form>

          <NavLink
            to="/"
            end
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => (isActive ? "nav-active" : "")}
          >
            Home
          </NavLink>

          <Link to="/#now-showing" onClick={handleMoviesNavClick}>
            Movies
          </Link>

          {user ? (
            <>
              <NavLink
                to="/bookings"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => (isActive ? "nav-active" : "")}
              >
                <Ticket size={16} />
                My Bookings
              </NavLink>
              {isOrganiser && (
                <NavLink
                  to="/organiser"
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) => (isActive ? "nav-active" : "")}
                >
                  <Clapperboard size={16} />
                  Organiser Studio
                </NavLink>
              )}
              <button
                type="button"
                className="mobile-logout-btn"
                onClick={handleLogout}
              >
                <LogOut size={16} />
                Sign Out ({user.name.split(" ")[0]})
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="gold-button"
              onClick={() => setMobileOpen(false)}
            >
              Sign In / Register
            </Link>
          )}
        </nav>
      )}
    </header>
  );
}
