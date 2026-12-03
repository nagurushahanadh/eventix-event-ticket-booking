import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

import api from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function restoreSession() {
      const token = sessionStorage.getItem(
        "cineverse_token"
      );

      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const response = await api.get("/auth/me");
        setUser(response.data.user);
      } catch {
        sessionStorage.removeItem(
          "cineverse_token"
        );
      } finally {
        setLoading(false);
      }
    }

    restoreSession();
  }, []);

  async function login(email, password) {
    const response = await api.post(
      "/auth/login",
      { email, password }
    );

    sessionStorage.setItem(
      "cineverse_token",
      response.data.token
    );

    setUser(response.data.user);

    return response.data.user;
  }

  async function register(name, email, password) {
    const response = await api.post(
      "/auth/register",
      { name, email, password }
    );

    sessionStorage.setItem(
      "cineverse_token",
      response.data.token
    );

    setUser(response.data.user);

    return response.data.user;
  }

  async function registerOrganiser(name, email, password, inviteCode) {
    const response = await api.post("/auth/organiser/register", {
      name,
      email,
      password,
      inviteCode,
    });

    sessionStorage.setItem("cineverse_token", response.data.token);
    setUser(response.data.user);

    return response.data.user;
  }

  function logout() {
    sessionStorage.removeItem(
      "cineverse_token"
    );

    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        registerOrganiser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}