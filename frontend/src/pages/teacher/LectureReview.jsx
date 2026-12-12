import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { ChevronLeft, Loader2, Play } from "lucide-react";
import { getLectureReview, saveSlideTimings, publishLecture } from "../../api/lecture.api";
import { pickAudioUrl } from "../../lib/audio";
import { formatTime, parseTime } from "../../lib/time";

const confidenceBadge = (c, t) => {
  if (c === undefined || c === null) return null;
  if (c >= 0.6) return <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700">{t("timingConfident")}</span>;
  if (c >= 0.3) return <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">{t("timingCheck")}</span>;
  return <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700">{t("timingCheckCarefully")}</span>;
};

// A4 — teacher reviews the AI's slide timings, adjusts them and publishes.
export default function LectureReview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const audioRef = useRef(null);
  const [lecture, setLecture] = useState(null);
  const [times, setTimes] = useState([]); // text per slide, e.g. "1:05"
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getLectureReview(id)
      .then(({ data }) => {
        setLecture(data.lecture);
        setTimes(data.lecture.slides.map((s) => formatTime(s.startTime)));
      })
      .catch(() => setError(t("accGenericError")));
  }, [id, t]);

  if (error) return <p className="p-8 text-center text-red-600">{error}</p>;
  if (!lecture)
    return (
      <div className="flex justify-center p-16">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );

  const seconds = times.map(parseTime);
  const problem = seconds.some((s) => s === null)
    ? t("timingInvalid")
    : seconds.some((s, i) => i > 0 && s < seconds[i - 1])
      ? t("timingOrder")
      : "";

  const setTime = (i, text) => setTimes((list) => list.map((v, k) => (k === i ? text : v)));
  const nudge = (i, delta) => setTime(i, formatTime(Math.max(0, (seconds[i] ?? 0) + delta)));
  const playFrom = (i) => {
    if (!audioRef.current || seconds[i] === null) return;
    audioRef.current.currentTime = seconds[i];
    audioRef.current.play().catch(() => {});
  };

  const save = async (publish) => {
    if (problem) return toast.error(problem);
    setSaving(true);
    try {
      await saveSlideTimings(id, seconds);
      if (publish) {
        await publishLecture(id);
        toast.success(t("lecturePublished"));
        navigate("/teacher");
      } else {
        toast.success(t("timingsSaved"));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || t("accGenericError"));
    } finally {
      setSaving(false);
    }
  };

  const published = lecture.status === "published";
  const stillWorking = lecture.status === "processing";

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6">
      <button onClick={() => navigate(-1)} className="inline-flex items-center text-blue-600 mb-4">
        <ChevronLeft className="w-5 h-5" /> {t("back")}
      </button>
      <h1 className="text-2xl font-bold text-gray-900">{lecture.title}</h1>
      <p className="text-gray-500 mb-4">{lecture.course_name} · {t(`lectureStatus_${lecture.status}`)}</p>

      {stillWorking && (
        <div className="mb-4 rounded-lg bg-blue-50 border border-blue-200 p-3 text-sm text-blue-800">{t("timingStillWorking")}</div>
      )}
      {lecture.status === "review" && (
        <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">{t("timingReviewHelp")}</div>
      )}

      <div className="sticky top-16 z-10 bg-gray-50 py-2">
        <audio ref={audioRef} controls src={pickAudioUrl(lecture)} className="w-full" />
      </div>

      <ol className="mt-4 space-y-3">
        {lecture.slides.map((slide, i) => {
          const suggested = slide.suggestedStartTime;
          const differs = suggested !== undefined && seconds[i] !== null && Math.abs(suggested - seconds[i]) >= 1;
          return (
            <li key={slide.slideNumber} className="flex flex-col sm:flex-row gap-3 bg-white border rounded-xl p-3">
              <img src={slide.slideUrl} alt={`Slide ${slide.slideNumber}`} className="w-full sm:w-48 rounded border object-contain bg-gray-100" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{t("slideN", { n: slide.slideNumber })}</span>
                  {!published && confidenceBadge(slide.confidence, t)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-sm text-gray-600" htmlFor={`t-${i}`}>{t("startsAt")}</label>
                  <input
                    id={`t-${i}`}
                    value={times[i]}
                    onChange={(e) => setTime(i, e.target.value)}
                    disabled={i === 0}
                    className={`w-24 px-2 py-1 border rounded ${seconds[i] === null ? "border-red-500" : ""}`}
                  />
                  {i > 0 && (
                    <>
                      <button type="button" onClick={() => nudge(i, -5)} className="px-2 py-1 border rounded text-sm">−5s</button>
                      <button type="button" onClick={() => nudge(i, 5)} className="px-2 py-1 border rounded text-sm">+5s</button>
                    </>
                  )}
                  <button type="button" onClick={() => playFrom(i)} className="inline-flex items-center gap-1 px-2 py-1 border rounded text-sm text-blue-700">
                    <Play className="w-3 h-3" /> {t("playFromHere")}
                  </button>
                </div>
                {differs && (
                  <button type="button" onClick={() => setTime(i, formatTime(suggested))} className="text-xs text-indigo-700 underline">
                    {t("useSuggestion", { time: formatTime(suggested) })}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {problem && <p className="mt-4 text-red-600 text-sm">{problem}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button onClick={() => save(false)} disabled={saving} className="px-4 py-2 border rounded-lg">
          {t("saveTimings")}
        </button>
        {!published && (
          <button onClick={() => save(true)} disabled={saving} className="px-4 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700">
            {saving ? t("accSaving") : t("saveAndPublish")}
          </button>
        )}
      </div>
    </div>
  );
}
