import { useTranslation } from "react-i18next";
import { BookOpenText, Headphones, Video } from "lucide-react";

// L2 — Listen (or Watch) / Read switch above a lecture.
export default function ModeSwitch({ mode, onChange, canPlay, canRead, playKey = "listenMode" }) {
  const { t } = useTranslation();
  const PlayIcon = playKey === "watch" ? Video : Headphones;
  const button = (value, Icon, label, enabled) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      disabled={!enabled}
      onClick={() => onChange(value)}
      className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition ${
        mode === value ? "bg-indigo-600 text-white shadow" : "text-gray-700 hover:bg-gray-100"
      } disabled:opacity-40 disabled:cursor-not-allowed`}
    >
      <Icon className="w-4 h-4" /> {label}
    </button>
  );
  return (
    <div role="tablist" className="inline-flex bg-white border rounded-full p-1 gap-1" data-testid="mode-switch">
      {button("play", PlayIcon, t(playKey), canPlay)}
      {button("read", BookOpenText, t("readMode"), canRead)}
    </div>
  );
}
