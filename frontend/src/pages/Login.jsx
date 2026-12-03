import { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  Film,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";

import { MoviePoster } from "../components/MovieArtwork";
import { useAuth } from "../context/AuthContext";
import api, { getErrorMessage } from "../services/api";

export default function Login({ initialMode = "login" }) {
  const { user, loading: authLoading, login, register, registerOrganiser } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [asOrganiser, setAsOrganiser] = useState(false);
  const [inviteEnabled, setInviteEnabled] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showcaseMovies, setShowcaseMovies] = useState([]);

  const redirectTo = location.state?.from || "/";

  useEffect(() => {
    let active = true;
    api
      .get("/movies")
      .then((res) => {
        if (!active) return;
        const list = (res.data.movies || []).filter((m) => m.posterUrl);
        setShowcaseMovies(list.slice(0, 3));
      })
      .catch(() => {});

    api
      .get("/auth/organiser/status")
      .then((res) => {
        if (active) {
          setInviteEnabled(Boolean(res.data?.inviteRegistrationEnabled));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  if (!authLoading && user) {
    return <Navigate to={redirectTo} replace />;
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  function validateForm() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return "Please enter a valid email address.";
    }

    const passwordBytes = new TextEncoder().encode(password).length;
    if (passwordBytes > 72) {
      return "Password cannot exceed 72 bytes.";
    }

    if (mode === "register") {
      const trimmedName = name.trim();
      if (trimmedName.length < 2 || trimmedName.length > 100) {
        return "Full name must be between 2 and 100 characters.";
      }
      if (password.length < 8) {
        return "Password must be at least 8 characters long.";
      }
    } else if (!password) {
      return "Please enter your password.";
    }

    return "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      if (mode === "register") {
        if (asOrganiser && inviteEnabled) {
          await registerOrganiser(
            name.trim(),
            email.trim(),
            password,
            inviteCode.trim()
          );
        } else {
          await register(name.trim(), email.trim(), password);
        }
      } else {
        await login(email.trim(), password);
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page container">
      <div className="auth-shell">
        <aside className="auth-showcase">
          <div className="brand auth-brand">
            <div className="brand-crest">
              <Film size={19} />
            </div>
            <span className="brand-wordmark">
              Cine<span className="gold-text">Verse</span>
            </span>
          </div>

          <span className="gold-badge">
            <Sparkles size={12} />
            PRIVATE SCREENING ACCESS
          </span>

          <h1>
            Your Reserved Seat Awaits in{" "}
            <span className="gold-text">CineVerse</span>.
          </h1>
          <p>
            Sign in or create an account to lock seats for 2 minutes, complete
            idempotent checkout, and download your digital admission passes.
          </p>

          {showcaseMovies.length > 0 && (
            <div className="auth-poster-triptych" aria-hidden="true">
              {showcaseMovies.map((movie) => (
                <div key={movie.id} className="auth-mini-poster">
                  <MoviePoster movie={movie} />
                </div>
              ))}
            </div>
          )}

          <ul className="auth-highlights">
            <li>
              <ShieldCheck size={16} />
              60-seat auditorium layout with live availability
            </li>
            <li>
              <Lock size={16} />
              Two-minute server-backed reservation countdown
            </li>
          </ul>
        </aside>

        <section className="auth-card" aria-label="Authentication form">
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              className={mode === "login" ? "auth-tab active" : "auth-tab"}
              onClick={() => switchMode("login")}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              className={mode === "register" ? "auth-tab active" : "auth-tab"}
              onClick={() => switchMode("register")}
            >
              Create Account
            </button>
          </div>

          <div className="auth-header">
            <h2>
              {mode === "login" ? "Welcome Back" : "Join CineVerse"}
            </h2>
            <p>
              {mode === "login"
                ? "Enter your credentials to access your seats and tickets."
                : "Create an account to reserve seats and manage bookings."}
            </p>
          </div>

          {location.state?.from && (
            <div className="info-banner">
              Sign in or register to continue to your selected showtime.
            </div>
          )}

          {error && (
            <div className="error-message" role="alert">
              {error}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {mode === "register" && (
              <label className="form-field">
                <span>Full Name</span>
                <div className="input-wrap">
                  <UserRound size={17} />
                  <input
                    type="text"
                    name="name"
                    autoComplete="name"
                    placeholder="Alex Mercer"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </label>
            )}

            <label className="form-field">
              <span>Email Address</span>
              <div className="input-wrap">
                <Mail size={17} />
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
            </label>

            <label className="form-field">
              <span>Password</span>
              <div className="input-wrap">
                <Lock size={17} />
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  placeholder={
                    mode === "login"
                      ? "Enter your password"
                      : "Minimum 8 characters"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            {mode === "register" && inviteEnabled && (
              <>
                <label className="organiser-checkbox">
                  <input
                    type="checkbox"
                    checked={asOrganiser}
                    onChange={(e) => setAsOrganiser(e.target.checked)}
                    disabled={submitting}
                  />
                  <span>Register as Organiser (Invite Code required)</span>
                </label>

                {asOrganiser && (
                  <label className="form-field">
                    <span>Organiser Invite Code</span>
                    <div className="input-wrap">
                      <ShieldCheck size={17} />
                      <input
                        type="password"
                        name="inviteCode"
                        placeholder="Enter server invite code"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value)}
                        disabled={submitting}
                        required
                      />
                    </div>
                  </label>
                )}
              </>
            )}

            <button
              type="submit"
              className="gold-button auth-submit"
              disabled={submitting}
            >
              {submitting
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
