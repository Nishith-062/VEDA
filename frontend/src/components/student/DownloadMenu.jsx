import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle, ChevronDown, Download } from "lucide-react";
import { defaultOptionKey, formatBytes, isFull, isSlowConnection, upgradeSize } from "../../lib/download";

const HINTS = { audio: "dlFullHintAudio", video: "dlFullHintVideo" };

// L2 — choose what to download, with the size of each choice shown first.
//   options: downloadOptions(...)   stored: parts on the device, or null
//   onDownload(parts) downloads (or completes) the lecture
export default function DownloadMenu({ lectureType, lecture, options, stored, busy, onDownload, audioOpts }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const connection = typeof navigator !== "undefined" ? navigator.connection : undefined;
  const preferred = defaultOptionKey(options, connection);

  if (busy) {
    return (
      <span className="flex-1 flex items-center justify-center bg-gray-100 text-gray-600 py-2 m-3 rounded-full text-sm">
        {t("downloading")}
      </span>
    );
  }

  if (stored && isFull(lectureType, stored)) {
    return (
      <span className="flex items-center gap-2 flex-1 justify-center bg-green-50 border border-green-200 text-green-600 py-2 m-3 rounded-full font-medium shadow-sm">
        <CheckCircle className="w-4 h-4" /> {t("saved")}
      </span>
    );
  }

  // Saved without audio/video: offer to add it (only the missing parts are downloaded)
  if (stored) {
    const extra = upgradeSize(lectureType, lecture, stored, audioOpts);
    return (
      <div className="flex-1 flex flex-col items-center m-3 gap-1" data-testid="download-saved-partial">
        <span className="text-xs text-green-700 flex items-center gap-1">
          <CheckCircle className="w-3.5 h-3.5" /> {stored.slides && lectureType === "audio" ? t("savedSlidesText") : t("savedTextOnly")}
        </span>
        <button
          type="button"
          onClick={() => onDownload({ media: true, slides: true })}
          className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 py-2 rounded-full text-sm font-medium"
        >
          {t(lectureType === "audio" ? "addAudio" : "addVideo", { size: formatBytes(extra.bytes, extra.approx) })}
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 m-3 relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full bg-gray-100 cursor-pointer hover:bg-gray-200 text-gray-700 py-2 rounded-full font-medium shadow-sm transition flex items-center justify-center gap-2"
      >
        <Download className="w-4 h-4" /> {t("download")} <ChevronDown className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute z-20 right-0 left-0 sm:left-auto sm:w-72 mt-2 bg-white border rounded-xl shadow-lg p-2" role="menu" data-testid="download-menu">
          {isSlowConnection(connection) && preferred === "text" && (
            <p className="text-xs text-amber-700 bg-amber-50 rounded-md px-2 py-1 mb-2">{t("dlSlowConnection")}</p>
          )}
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              role="menuitem"
              data-option={option.key}
              onClick={() => {
                setOpen(false);
                onDownload(option.parts);
              }}
              className={`w-full text-left rounded-lg px-3 py-2 mb-1 flex items-center justify-between gap-3 ${
                option.key === preferred ? "bg-indigo-600 text-white hover:bg-indigo-700" : "hover:bg-gray-100 text-gray-800"
              }`}
            >
              <span>
                <span className="block text-sm font-medium">
                  {t({ full: "dlFull", slides: "dlSlides", text: "dlText" }[option.key])}
                </span>
                <span className={`block text-xs ${option.key === preferred ? "text-indigo-100" : "text-gray-500"}`}>
                  {t(option.key === "full" ? HINTS[lectureType] : option.key === "slides" ? "dlSlidesHint" : "dlTextHint")}
                </span>
              </span>
              <span className="text-sm font-semibold whitespace-nowrap">{formatBytes(option.bytes, option.approx)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
