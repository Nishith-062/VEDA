import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { Sparkles } from "lucide-react";
import { getMyLectures } from "../../api/teacher.api";
import { retryAi } from "../../api/lecture.api";

const BADGE = {
  ready: "bg-green-100 text-green-700",
  published: "bg-green-100 text-green-700",
  draft: "bg-amber-100 text-amber-800",
  generating: "bg-blue-100 text-blue-700",
  hidden: "bg-gray-100 text-gray-600",
  processing: "bg-blue-100 text-blue-700",
  failed: "bg-red-100 text-red-700",
  none: "bg-gray-100 text-gray-600",
  review: "bg-amber-100 text-amber-800",
};

const Badge = ({ kind, children }) => (
  <span className={`text-xs px-2 py-1 rounded-full whitespace-nowrap ${BADGE[kind] || BADGE.none}`}>{children}</span>
);

const linkClass = "text-xs text-indigo-700 border border-indigo-200 rounded px-2 py-1 hover:bg-indigo-50 whitespace-nowrap";

// Teacher dashboard: what the AI worker has done for recent lectures, and what needs the
// teacher (review slide timings, retry, edit notes).
export default function LectureAiStatus() {
  const { t } = useTranslation();
  const [lectures, setLectures] = useState(null);

  const load = () =>
    getMyLectures()
      .then((res) => setLectures(res.data.lectures || []))
      .catch(() => setLectures([]));

  useEffect(() => {
    load();
  }, []);

  const retry = async (lecture) => {
    try {
      await retryAi(lecture.lectureType, lecture._id);
      toast.success(t("aiQueuedAgain"));
      load();
    } catch {
      toast.error(t("accGenericError"));
    }
  };

  if (!lectures?.length) return null;

  return (
    <section className="bg-white border rounded-2xl shadow-sm p-6">
      <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2 mb-1">
        <Sparkles className="w-5 h-5 text-indigo-600" />
        {t("aiProcessing")}
      </h2>
      <p className="text-sm text-gray-500 mb-4">{t("aiProcessingHelp")}</p>
      <ul className="divide-y">
        {lectures.slice(0, 10).map((l) => {
          const transcript = l.transcript?.status || "none";
          const notes = l.notes?.status || "none";
          const quiz = l.quiz || { status: "none" };
          const waitingForTimings = l.lectureType === "audio" && ["processing", "review"].includes(l.status);
          const canRetry = transcript === "failed" || notes === "failed" || (transcript === "none" && !waitingForTimings) ||
            (transcript === "ready" && notes === "none" && !waitingForTimings);
          return (
            <li key={`${l.lectureType}-${l._id}`} className="py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-gray-800">{l.title}</p>
                <p className="text-xs text-gray-500">
                  {l.course_name} · {l.lectureType === "audio" ? t("audioLecture") : t("videoLecture")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {waitingForTimings && (
                  <>
                    <Badge kind={l.status === "review" ? "review" : "processing"}>{t(`lectureStatus_${l.status}`)}</Badge>
                    <Link to={`/teacher/lectures/${l._id}/review`} className={linkClass}>
                      {l.status === "review" ? t("reviewTimings") : t("enterTimingsMyself")}
                    </Link>
                  </>
                )}
                <Badge kind={transcript}>{t(`transcriptStatus_${transcript}`)}</Badge>
                {notes !== "none" && <Badge kind={notes}>{t(`notesStatus_${notes}`)}</Badge>}
                {notes === "ready" && (
                  <Link to={`/teacher/lectures/${l.lectureType}/${l._id}/notes`} className={linkClass}>
                    {t("editNotes")}
                  </Link>
                )}
                {transcript === "ready" && (
                  <>
                    {quiz.status !== "none" && (
                      <Badge kind={quiz.status}>
                        {quiz.status === "published" ? t("quizBadge_published", { version: quiz.version }) : t(`quizBadge_${quiz.status}`)}
                      </Badge>
                    )}
                    <Link to={`/teacher/lectures/${l.lectureType}/${l._id}/quiz`} className={linkClass}>
                      {quiz.status === "draft" ? t("reviewQuiz") : quiz.status === "none" || quiz.status === "failed" ? t("makeQuiz") : t("editQuiz")}
                    </Link>
                  </>
                )}
                {canRetry && (
                  <button onClick={() => retry(l)} className={linkClass}>
                    {transcript === "failed" || notes === "failed" ? t("retry") : transcript === "none" ? t("aiTranscribe") : t("aiMakeNotes")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
