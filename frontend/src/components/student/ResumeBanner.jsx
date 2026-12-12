import { useTranslation } from "react-i18next";
import { History } from "lucide-react";
import { formatTime } from "../../lib/time";

// "Continue from 12:40?" above a lecture player (C6).
export default function ResumeBanner({ seconds, onResume, onDismiss }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      data-testid="resume-banner"
      className="flex flex-wrap items-center gap-3 bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-lg px-4 py-3 mb-4"
    >
      <History className="w-5 h-5 shrink-0" />
      <span className="flex-1 text-sm font-medium">{t("continueFrom", { time: formatTime(seconds) })}</span>
      <button
        type="button"
        onClick={onResume}
        className="px-3 py-1.5 text-sm rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
      >
        {t("continue")}
      </button>
      <button type="button" onClick={onDismiss} className="px-3 py-1.5 text-sm rounded-md text-indigo-700 hover:bg-indigo-100">
        {t("startOver")}
      </button>
    </div>
  );
}
