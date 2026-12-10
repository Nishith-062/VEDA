import { Navigate } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";

// Renders `children` only for a logged-in user with the given role; otherwise sends them to /login.
export default function ProtectedRoute({ role, children }) {
  const authUser = useAuthStore((state) => state.authUser);

  if (authUser?.role !== role) return <Navigate to="/login" replace />;
  return children;
}
