import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import "./App.css";
import { useAuthStore } from "./store/useAuthStore";
import usePwaInstallPrompt from "./hooks/usePwaInstallPrompt";
import AppRoutes from "./routes/AppRoutes";
import { startSync } from "./lib/sync";
import Navbar from "./components/layout/Navbar";
import Footer from "./components/layout/Footer";
import LoadingScreen from "./components/layout/LoadingScreen";
import OfflineWatcher from "./components/layout/OfflineWatcher";
import Chatbot from "./components/teacher/Chatbot";

// Full-screen pages that render without the navbar and footer
const FULLSCREEN_ROUTES = [
  /^\/teacher\/class\/[^/]+\/broadcast/,
  /^\/student\/live-class\/[^/]+/,
  /^\/teacher\/class\/[^/]+\/Slidebroadcast/,
  /^\/student\/audio-class\/[^/]+/,
];

function App() {
  const { authUser, checkAuth, isCheckingAuth } = useAuthStore();
  const { pathname } = useLocation();

  useEffect(() => {
    checkAuth();
  }, []);

  usePwaInstallPrompt();

  // Send progress recorded offline once a student is known (C6)
  useEffect(() => {
    if (authUser?.role === "Student") startSync();
  }, [authUser]);

  if (isCheckingAuth) {
    return <LoadingScreen />;
  }

  const isFullscreen = FULLSCREEN_ROUTES.some((route) => route.test(pathname));
  const showChatbot =
    authUser?.role === "Teacher" && !/^\/teacher\/class\/[^/]+\/Slidebroadcast$/.test(pathname);

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Toaster position="top-center" reverseOrder={false} />
      {!isFullscreen && <Navbar authUser={authUser} />}

      <main className="flex-grow">
        <OfflineWatcher />
        <AppRoutes />
      </main>

      {showChatbot && <Chatbot />}
      {!isFullscreen && <Footer />}
    </div>
  );
}

export default App;
