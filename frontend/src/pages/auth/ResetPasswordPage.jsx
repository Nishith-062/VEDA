import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { resetPassword } from "../../api/auth.api";
import AuthCard from "../../components/auth/AuthCard";
import Notice from "../../components/auth/Notice";
import { inputClass, buttonClass } from "../../components/auth/authStyles";

const MIN_PASSWORD_LENGTH = 8;

// Used for "forgot password" links and for admin invite / create-admin links.
export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const { token } = useParams();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [linkBroken, setLinkBroken] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < MIN_PASSWORD_LENGTH) return setError(t("accPasswordTooShort"));
    if (password !== confirm) return setError(t("accPasswordsDontMatch"));

    setSaving(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      const { status, data } = err.response || {};
      if (data?.code === "TOKEN_EXPIRED" || data?.code === "TOKEN_INVALID") {
        setLinkBroken(true);
        setError(data.code === "TOKEN_EXPIRED" ? t("accLinkExpired") : t("accLinkInvalid"));
      } else {
        setError(status === 429 ? t("accTooManyRequests") : data?.message || t("accGenericError"));
      }
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <AuthCard title={t("accResetTitle")}>
        <Notice>{t("accResetDone")}</Notice>
        <Link to="/login" className={`block text-center ${buttonClass(false)}`}>
          {t("login")}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("accResetTitle")}>
      <Notice error>{error}</Notice>
      {linkBroken ? (
        <Link to="/forgot-password" className={`block text-center ${buttonClass(false)}`}>
          {t("accRequestNewLink")}
        </Link>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("accNewPassword")}
            aria-label={t("accNewPassword")}
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            className={inputClass}
            required
          />
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder={t("accConfirmPassword")}
            aria-label={t("accConfirmPassword")}
            autoComplete="new-password"
            className={inputClass}
            required
          />
          <p className="text-xs text-gray-500">{t("accPasswordRule")}</p>
          <button type="submit" disabled={saving} className={buttonClass(saving)}>
            {saving ? t("accSaving") : t("accSavePassword")}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
