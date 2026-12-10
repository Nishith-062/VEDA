import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { forgotPassword } from "../../api/auth.api";
import AuthCard from "../../components/auth/AuthCard";
import Notice from "../../components/auth/Notice";
import { inputClass, buttonClass } from "../../components/auth/authStyles";

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      await forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err.response?.status === 429 ? t("accTooManyRequests") : t("accGenericError"));
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthCard title={t("accForgotTitle")}>
      <Notice error>{error}</Notice>
      {sent ? (
        <Notice>{t("accForgotSent")}</Notice>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-gray-600 text-sm">{t("accForgotHelp")}</p>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("accEmailLabel")}
            aria-label={t("accEmailLabel")}
            className={inputClass}
            required
          />
          <button type="submit" disabled={sending} className={buttonClass(sending)}>
            {sending ? t("accSending") : t("accForgotButton")}
          </button>
        </form>
      )}
      <p className="text-center mt-4">
        <Link to="/login" className="text-indigo-600 hover:underline text-sm">
          {t("accBackToLogin")}
        </Link>
      </p>
    </AuthCard>
  );
}
