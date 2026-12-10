import { useState } from "react";
import { useTranslation } from "react-i18next";
import { changePassword } from "../../api/auth.api";
import { useAuthStore } from "../../store/useAuthStore";
import AuthCard from "../../components/auth/AuthCard";
import Notice from "../../components/auth/Notice";
import { inputClass, buttonClass } from "../../components/auth/authStyles";

const MIN_PASSWORD_LENGTH = 8;

export default function ChangePasswordPage() {
  const { t } = useTranslation();
  const setToken = useAuthStore((state) => state.setToken);
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState({ error: false, text: "" });

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.next.length < MIN_PASSWORD_LENGTH)
      return setNotice({ error: true, text: t("accPasswordTooShort") });
    if (form.next !== form.confirm)
      return setNotice({ error: true, text: t("accPasswordsDontMatch") });

    setSaving(true);
    try {
      const res = await changePassword(form.current, form.next);
      setToken(res.data.token); // the old session token no longer works
      setForm({ current: "", next: "", confirm: "" });
      setNotice({ error: false, text: t("accChangeDone") });
    } catch (err) {
      setNotice({ error: true, text: err.response?.data?.message || t("accGenericError") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthCard title={t("accChangeTitle")}>
      <Notice error={notice.error}>{notice.text}</Notice>
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="password"
          value={form.current}
          onChange={update("current")}
          placeholder={t("accCurrentPassword")}
          aria-label={t("accCurrentPassword")}
          autoComplete="current-password"
          className={inputClass}
          required
        />
        <input
          type="password"
          value={form.next}
          onChange={update("next")}
          placeholder={t("accNewPassword")}
          aria-label={t("accNewPassword")}
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          className={inputClass}
          required
        />
        <input
          type="password"
          value={form.confirm}
          onChange={update("confirm")}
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
    </AuthCard>
  );
}
