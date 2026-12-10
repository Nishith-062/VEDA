import { useEffect } from "react";

// Shows the browser's "Install app" prompt shortly after load, if one was captured
// by pwa/installPrompt.js (beforeinstallprompt fires before React mounts).
export default function usePwaInstallPrompt(delayMs = 1000) {
  useEffect(() => {
    const tryInstallPwa = async () => {
      const deferredPrompt = window.__deferredPwaPrompt;
      if (!deferredPrompt) return;

      deferredPrompt.prompt();

      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        console.log("PWA installed ✅");
      } else {
        console.log("PWA dismissed ❌");
      }

      window.__deferredPwaPrompt = null;
    };

    const timeout = setTimeout(tryInstallPwa, delayMs);
    return () => clearTimeout(timeout);
  }, [delayMs]);
}
