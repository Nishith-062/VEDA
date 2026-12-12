import { useTranslation } from "react-i18next";
import { CheckCircle } from "lucide-react";

// Thin progress bar for a lecture card: { percent, done } from displayProgress() (C6).
export default function ProgressBar({ percent = 0, done = false, className = "" }) {
  const { t } = useTranslation();
  if (!done && percent <= 0) return null;
  const label = done ? t("completed") : t("percentHeard", { p: percent });
  return (
    <div className={`flex items-center gap-2 text-xs ${className}`} title={label} data-testid="lecture-progress">
      <div
        className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={done ? 100 : percent}
        aria-label={label}
      >
        <div className={`h-full ${done ? "bg-green-500" : "bg-indigo-500"}`} style={{ width: `${done ? 100 : percent}%` }} />
      </div>
      {done ? (
        <span className="flex items-center gap-1 text-green-700 font-medium">
          <CheckCircle className="w-3.5 h-3.5" /> {t("completed")}
        </span>
      ) : (
        <span className="text-gray-500">{percent}%</span>
      )}
    </div>
  );
}
