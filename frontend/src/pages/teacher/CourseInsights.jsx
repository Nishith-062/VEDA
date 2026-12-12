import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ArrowDown, ArrowUp, BarChart3, ChevronLeft, Loader2 } from "lucide-react";
import { getCourseInsights, getLectureInsights } from "../../api/teacher.api";
import ListeningCurve from "../../components/teacher/ListeningCurve";
import { daysAgo, needsAttention, sortStudents, stopPoint } from "../../lib/insights";
import { formatTime } from "../../lib/time";

// A8 — what a teacher learns from their course: who is falling behind, which lectures lose
// students, and which questions students get wrong. Numbers are refreshed every few minutes.

const Tile = ({ label, value }) => (
  <div className="bg-white border rounded-xl p-4">
    <p className="text-sm text-gray-500">{label}</p>
    <p className="text-3xl font-bold text-gray-900 mt-1">{value}</p>
  </div>
);

const Loading = () => (
  <div className="flex justify-center p-10">
    <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
  </div>
);

function LectureDetail({ lecture }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setData(null);
    setFailed(false);
    getLectureInsights(lecture.lectureType, lecture.lectureId)
      .then((res) => setData(res.data))
      .catch(() => setFailed(true));
  }, [lecture.lectureType, lecture.lectureId]);

  if (failed) return <p className="text-sm text-red-600">{t("accGenericError")}</p>;
  if (!data) return <Loading />;

  const stop = stopPoint(data.curve, data.lecture.slides);
  const hardest = data.quiz ? [...data.quiz.questions].filter((q) => q.answered).sort((a, b) => a.correct - b.correct) : [];

  return (
    <section className="bg-white border rounded-xl p-5 space-y-6" data-testid="lecture-insights">
      <header>
        <h3 className="text-lg font-semibold text-gray-900">{data.lecture.title}</h3>
        <p className="text-sm text-gray-500">
          {t("insightsLectureCounts", { started: data.started, completed: data.completed, students: data.students })}
        </p>
      </header>

      <div className="space-y-2">
        <h4 className="font-semibold text-gray-800">{t("insightsWhereStop")}</h4>
        {data.started > 0 && (
          <p className="text-sm text-gray-700" data-testid="stop-summary">
            {stop
              ? stop.slideNumber != null
                ? t("insightsStopAtSlide", { slide: stop.slideNumber, time: formatTime(stop.t) })
                : t("insightsStopAtTime", { time: formatTime(stop.t) })
              : t("insightsMostFinish")}
          </p>
        )}
        <ListeningCurve curve={data.curve} duration={data.lecture.duration} slides={data.lecture.slides} started={data.started} />
      </div>

      <div className="space-y-2">
        <h4 className="font-semibold text-gray-800">{t("insightsHardest")}</h4>
        {!data.quiz ? (
          <p className="text-sm text-gray-500">{t("insightsNoQuiz")}</p>
        ) : !hardest.length ? (
          <p className="text-sm text-gray-500">{t("insightsNoAttempts")}</p>
        ) : (
          <>
            <p className="text-xs text-gray-500">{t("insightsQuizBasis", { count: data.quiz.attempts, version: data.quiz.version })}</p>
            <ol className="space-y-2" data-testid="hardest-questions">
              {hardest.map((q) => (
                <li key={q.id} className="border rounded-lg p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-gray-900">{q.text}</p>
                    <span className={`text-sm font-semibold whitespace-nowrap ${q.correct < 50 ? "text-red-700" : "text-gray-800"}`}>
                      {t("insightsPercentRight", { percent: q.correct })}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 mt-1">
                    {t("correctAnswerIs")} {q.options[q.answer]}
                    {q.topWrong && (
                      <>
                        {" · "}
                        {t("insightsMostChosenWrong", { option: q.options[q.topWrong.option], count: q.topWrong.count })}
                      </>
                    )}
                    {q.startTime != null && ` · ${formatTime(q.startTime)}`}
                    {q.slideNumber != null && ` (${t("slideN", { n: q.slideNumber })})`}
                  </p>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </section>
  );
}

export default function CourseInsights() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [sort, setSort] = useState({ column: "name", direction: "asc" });
  const [onlyAttention, setOnlyAttention] = useState(false);

  useEffect(() => {
    getCourseInsights(courseId)
      .then((res) => setData(res.data))
      .catch((err) => setError(err?.response?.status === 403 ? t("insightsForbidden") : t("accGenericError")));
  }, [courseId, t]);

  const students = useMemo(() => {
    if (!data) return [];
    const list = onlyAttention ? needsAttention(data.students) : data.students;
    return sortStudents(list, sort.column, sort.direction);
  }, [data, onlyAttention, sort]);

  if (error) return <p className="max-w-3xl mx-auto p-6 text-red-700">{error}</p>;
  if (!data) return <Loading />;

  const attentionCount = needsAttention(data.students).length;
  const toggleSort = (column) =>
    setSort((s) =>
      s.column === column
        ? { column, direction: s.direction === "asc" ? "desc" : "asc" }
        : { column, direction: column === "name" ? "asc" : "desc" }
    );
  const sortHeader = (column, label, className = "") => (
    <th className={`py-2 px-3 font-medium ${className}`} aria-sort={sort.column === column ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
      <button onClick={() => toggleSort(column)} className="inline-flex items-center gap-1 hover:text-gray-900">
        {label}
        {sort.column === column && (sort.direction === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
      </button>
    </th>
  );
  const lastActive = (date) => {
    const days = daysAgo(date);
    return days === null ? t("insightsNever") : days === 0 ? t("insightsToday") : t("insightsDaysAgo", { count: days });
  };
  const score = (value) => (value === null || value === undefined ? "—" : `${value}%`);

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-8">
      <button onClick={() => navigate(-1)} className="inline-flex items-center text-blue-600">
        <ChevronLeft className="w-5 h-5" /> {t("back")}
      </button>
      <header>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-indigo-600" />
          {t("insightsTitle", { course: data.course.course_name })}
        </h1>
        <p className="text-sm text-gray-500 mt-1">{t("insightsHelp")}</p>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" data-testid="insights-overview">
        <Tile label={t("insightsStudents")} value={data.overview.students} />
        <Tile label={t("insightsLectures")} value={data.overview.lectures} />
        <Tile label={t("insightsAvgCompletion")} value={`${data.overview.avgCompletion}%`} />
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-gray-800">{t("insightsLecturesHeading")}</h2>
        <p className="text-sm text-gray-500">{t("insightsLecturesHelp")}</p>
        <div className="overflow-x-auto bg-white border rounded-xl">
          <table className="w-full text-sm" data-testid="insights-lectures">
            <thead className="text-left text-gray-500 border-b">
              <tr>
                <th className="py-2 px-3 font-medium">{t("insightsLecture")}</th>
                <th className="py-2 px-3 font-medium text-right">{t("insightsStarted")}</th>
                <th className="py-2 px-3 font-medium text-right">{t("insightsCompleted")}</th>
                <th className="py-2 px-3 font-medium text-right">{t("insightsQuizTakers")}</th>
                <th className="py-2 px-3 font-medium text-right">{t("insightsAvgFirstScore")}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {data.lectures.map((l) => {
                const isSelected = selected?.lectureId === l.lectureId;
                return (
                  <tr key={`${l.lectureType}-${l.lectureId}`} className={`border-b last:border-0 ${isSelected ? "bg-indigo-50" : "hover:bg-gray-50"}`}>
                    <td className="py-2 px-3">
                      <button onClick={() => setSelected(isSelected ? null : l)} className="text-left text-indigo-700 hover:underline" aria-expanded={isSelected}>
                        {l.title}
                      </button>
                      <span className="ml-2 text-xs text-gray-400">{l.lectureType === "audio" ? t("audioLecture") : t("videoLecture")}</span>
                    </td>
                    <td className="py-2 px-3 text-right">{l.started}%</td>
                    <td className="py-2 px-3 text-right">{l.completed}%</td>
                    <td className="py-2 px-3 text-right">{l.quizTakers}</td>
                    <td className="py-2 px-3 text-right">{score(l.avgScore)}</td>
                  </tr>
                );
              })}
              {!data.lectures.length && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-gray-500">{t("insightsNoLectures")}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {selected && <LectureDetail lecture={selected} />}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-gray-800">{t("insightsStudentsHeading")}</h2>
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={onlyAttention} onChange={(e) => setOnlyAttention(e.target.checked)} data-testid="attention-filter" />
            {t("insightsNeedsAttentionN", { count: attentionCount })}
          </label>
        </div>
        <p className="text-sm text-gray-500">{t("insightsAttentionHelp")}</p>
        <div className="overflow-x-auto bg-white border rounded-xl">
          <table className="w-full text-sm" data-testid="insights-students">
            <thead className="text-left text-gray-500 border-b">
              <tr>
                {sortHeader("name", t("insightsStudent"))}
                {sortHeader("completed", t("insightsLecturesDone"), "text-right")}
                {sortHeader("lastActive", t("insightsLastActive"))}
                {sortHeader("avgScore", t("insightsAvgScore"), "text-right")}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {students.map((s) => (
                <tr key={s.id} className="border-b last:border-0" data-testid="student-row">
                  <td className="py-2 px-3">
                    <span className="text-gray-900">{s.name}</span>
                    {s.attention.map((reason) => (
                      <span key={reason} className="ml-2 inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        <AlertTriangle className="w-3 h-3" /> {t(`insightsReason_${reason}`)}
                      </span>
                    ))}
                  </td>
                  <td className="py-2 px-3 text-right">{t("insightsOfLectures", { done: s.completed, total: data.overview.lectures })}</td>
                  <td className="py-2 px-3">{lastActive(s.lastActive)}</td>
                  <td className="py-2 px-3 text-right">{score(s.avgScore)}</td>
                </tr>
              ))}
              {!students.length && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-gray-500">{onlyAttention ? t("insightsNobodyBehind") : t("insightsNoStudents")}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-400">{t("insightsScoreNote")}</p>
      </section>
    </div>
  );
}
