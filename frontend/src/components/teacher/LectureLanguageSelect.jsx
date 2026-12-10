import { useTranslation } from "react-i18next";

// Spoken language of a lecture, used by the AI worker for transcription.
export default function LectureLanguageSelect({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <div>
      <label className="block mb-2 font-medium text-gray-700">{t("lectureLanguage")}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-4 py-2 border rounded-lg bg-white"
      >
        <option value="auto">{t("langAuto")}</option>
        <option value="hi">हिंदी (Hindi)</option>
        <option value="en">English</option>
      </select>
      <p className="text-xs text-gray-500 mt-1">{t("lectureLanguageHelp")}</p>
    </div>
  );
}
