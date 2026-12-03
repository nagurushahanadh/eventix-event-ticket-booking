import { ShieldAlert } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="container empty-state">
        Verifying your session...
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (Array.isArray(roles) && roles.length > 0 && !roles.includes(user.role)) {
    return (
      <main className="container page-section">
        <div className="panel empty-state">
          <ShieldAlert size={34} className="muted-icon" />
          <h3>Organiser Access Required</h3>
          <p>
            This studio is restricted to provisioned Organiser accounts. Your
            current account role is <strong>{user.role}</strong>.
          </p>
          <Link to="/" className="gold-button">
            Back to Movies
          </Link>
        </div>
      </main>
    );
  }

  return children;
}
