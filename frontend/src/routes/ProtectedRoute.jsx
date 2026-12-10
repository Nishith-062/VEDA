import { Navigate } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";

// Renders `children` only for a logged-in user whose role is `role` (a role name or a list of
// role names); otherwise sends them to /login.
export default function ProtectedRoute({ role, children }) {
  const authUser = useAuthStore((state) => state.authUser);
  const allowed = Array.isArray(role) ? role : [role];

  if (!allowed.includes(authUser?.role)) return <Navigate to="/login" replace />;
  return children;
}
