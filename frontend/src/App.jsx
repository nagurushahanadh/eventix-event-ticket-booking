import {
  BrowserRouter,
  Routes,
  Route,
  Link,
} from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";
import Footer from "./components/Footer";
import Navbar from "./components/Navbar";
import ProtectedRoute from "./components/ProtectedRoute";
import Home from "./pages/Home";
import Login from "./pages/Login";
import MovieDetails from "./pages/MovieDetails";
import SeatBooking from "./pages/SeatBooking";
import Bookings from "./pages/Bookings";
import OrganiserDashboard from "./pages/OrganiserDashboard";

import "./App.css";

function NotFound() {
  return (
    <main className="container empty-state">
      <h1>Page Not Found</h1>
      <p>The page you are looking for does not exist in CineVerse.</p>
      <Link to="/" className="primary-button">
        Back to Movies
      </Link>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="app-shell">
          <Navbar />

          <div className="app-main">
            <Routes>
              <Route path="/" element={<Home />} />

              <Route
                path="/login"
                element={<Login key="login" initialMode="login" />}
              />
              <Route
                path="/register"
                element={<Login key="register" initialMode="register" />}
              />

              <Route path="/movies/:id" element={<MovieDetails />} />
              <Route path="/shows/:id" element={<SeatBooking />} />

              <Route
                path="/bookings"
                element={
                  <ProtectedRoute>
                    <Bookings />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/organiser"
                element={
                  <ProtectedRoute roles={["ORGANISER", "ADMIN"]}>
                    <OrganiserDashboard />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<NotFound />} />
            </Routes>
          </div>

          <Footer />
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}
