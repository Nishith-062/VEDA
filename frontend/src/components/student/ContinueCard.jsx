import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PlayCircle } from "lucide-react";
import { getAllProgress } from "../../lib/videoDB";
import { lecturePath, pickContinue } from "../../lib/progress";
import { formatTime } from "../../lib/time";

// "Continue: <lecture> — 12:40" on the student dashboard. Read from this device, so it
// works offline (C6).
export default function ContinueCard({ userId }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [record, setRecord] = useState(null);

  useEffect(() => {
    getAllProgress()
      .then((records) => setRecord(pickContinue(records, userId)))
      .catch(() => setRecord(null));
  }, [userId]);

  if (!record) return null;
  const at = Math.floor(record.lastPosition);

  return (
    <div className="bg-white rounded-2xl shadow-sm border p-6 flex flex-col md:flex-row items-center justify-between gap-6" data-testid="continue-card">
      <div className="flex items-center gap-4 min-w-0">
        <div className="bg-indigo-100 p-3 rounded-full">
          <PlayCircle className="w-8 h-8 text-indigo-600" />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-gray-800">{t("continueLecture")}</h2>
          <p className="text-gray-500 text-sm truncate">
            {record.title} — {formatTime(at)}
          </p>
        </div>
      </div>
      <button
        onClick={() => navigate(`${lecturePath(record.lectureType, record.lectureId)}?t=${at}`)}
        className="w-full md:w-auto px-6 py-2 cursor-pointer rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-sm transition"
      >
        {t("continue")}
      </button>
    </div>
  );
}
