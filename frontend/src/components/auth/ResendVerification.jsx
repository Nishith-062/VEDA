import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { resendVerification } from "../../api/auth.api";

const COOLDOWN_SECONDS = 60; // matches the backend's per-user email cooldown

// Email field + "Resend verification email" button with a 60-second cooldown.
export default function ResendVerification({ initialEmail = "" }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const handleResend = async (e) => {
    e.preventDefault();
    setSending(true);
    setMessage("");
    try {
      await resendVerification(email);
      setMessage(t("accResendSent"));
      setSecondsLeft(COOLDOWN_SECONDS);
    } catch (err) {
      setMessage(err.response?.status === 429 ? t("accTooManyRequests") : t("accGenericError"));
    } finally {
      setSending(false);
    }
  };

  const disabled = sending || secondsLeft > 0 || !email;

  return (
    <form onSubmit={handleResend} className="mt-4 space-y-3 text-left">
      <p className="text-sm font-medium text-gray-700">{t("accResendTitle")}</p>
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t("accEmailLabel")}
        aria-label={t("accEmailLabel")}
        required
        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />
      <button
        type="submit"
        disabled={disabled}
        className={`w-full py-2 rounded-lg font-semibold text-white transition ${
          disabled ? "bg-indigo-300 cursor-not-allowed" : "bg-indigo-600 hover:bg-indigo-700"
        }`}
      >
        {sending
          ? t("accSending")
          : secondsLeft > 0
            ? t("accResendWait", { seconds: secondsLeft })
            : t("accResendButton")}
      </button>
      {message && <p className="text-sm text-gray-600">{message}</p>}
    </form>
  );
}
