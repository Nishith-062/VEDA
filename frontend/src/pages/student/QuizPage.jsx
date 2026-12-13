import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, ChevronLeft, Headphones, Loader2, RotateCcw, XCircle } from "lucide-react";
import { getQuiz } from "../../api/lecture.api";
import { getStoredQuiz, saveQuizOffline, addToOutbox, getOutbox } from "../../lib/videoDB";
import { syncNow, ATTEMPTS_SYNCED } from "../../lib/sync";
import { betterResult, gradeAnswers, newAttemptId, partPath } from "../../lib/quiz";
import { useAuthStore } from "../../store/useAuthStore";

// A5 — practice quiz, one question at a time with instant feedback (the answer key comes
// with the quiz, so this works offline). Finished attempts go to the outbox and are sent by
// the next sync; the server grades them again.
export default function QuizPage() {
  const { lectureType, id } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation(); // { title, best } from the lecture card, when opened from one
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.authUser?._id);

  const [quiz, setQuiz] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | missing | noAccess
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [finished, setFinished] = useState(null); // { score, total, attemptId, sent }
  const [best, setBest] = useState(state?.best || null);
  const startedAt = useRef(new Date().toISOString());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await getStoredQuiz(lectureType, id).catch(() => null);
      let current = stored;
      let refused = false;
      if (navigator.onLine) {
        try {
          // Unversioned: always the current version (a teacher may have published a new one)
          const { data } = await getQuiz(lectureType, id);
          current = { ...data, title: state?.title || stored?.title, best: betterResult(stored?.best, state?.best) };
          saveQuizOffline(current).catch(() => {}); // opened once online = available offline
        } catch (err) {
          if (err?.response?.status === 404) current = null; // hidden or removed by the teacher
          if (err?.response?.status === 403) {
            current = null; // not one of this student's courses
            refused = true;
          }
        }
      }
      // Attempts not sent yet count towards the best score too
      const waiting = (await getOutbox().catch(() => [])).filter(
        (a) => a.userId === userId && a.lectureType === lectureType && a.lectureId === id
      );
      if (cancelled) return;
      if (refused) return setStatus("noAccess");
      if (!current?.questions?.length) return setStatus("missing");
      setQuiz(current);
      setBest(waiting.reduce((b, a) => betterResult(b, a), betterResult(current.best, state?.best)));
      setStatus("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [lectureType, id, userId, state?.title, state?.best]);

  // The receipt for this attempt arrived: it is on the server now
  useEffect(() => {
    const onSynced = (e) => {
      if (e.detail.some((r) => r.attemptId === finished?.attemptId && r.status !== "rejected")) {
        setFinished((f) => ({ ...f, sent: true }));
      }
    };
    window.addEventListener(ATTEMPTS_SYNCED, onSynced);
    return () => window.removeEventListener(ATTEMPTS_SYNCED, onSynced);
  }, [finished?.attemptId]);

  const questions = useMemo(() => quiz?.questions || [], [quiz]);
  const question = questions[index];
  const chosen = answers[index];
  const answered = chosen !== undefined;

  const choose = (option) => {
    if (answered) return;
    setAnswers((a) => {
      const next = [...a];
      next[index] = option;
      return next;
    });
  };

  const finish = async () => {
    const final = questions.map((_, i) => (answers[i] === undefined ? null : answers[i]));
    const { score, total } = gradeAnswers(questions, final);
    const attempt = {
      id: newAttemptId(),
      userId,
      lectureType,
      lectureId: id,
      version: quiz.version,
      answers: final,
      startedAt: startedAt.current,
      finishedAt: new Date().toISOString(),
      score,
      total,
    };
    const newBest = betterResult(best, { score, total });
    setFinished({ score, total, attemptId: attempt.id, sent: false });
    setBest(newBest);
    try {
      await addToOutbox(attempt);
      await saveQuizOffline({ ...quiz, best: newBest });
    } catch (err) {
      console.warn("Attempt not saved:", err);
    }
    syncNow({ force: true });
  };

  const next = () => (index + 1 < questions.length ? setIndex(index + 1) : finish());

  const retake = () => {
    setAnswers([]);
    setIndex(0);
    setFinished(null);
    startedAt.current = new Date().toISOString();
  };

  const listen = (q) => navigate(partPath(lectureType, id, q.startTime));
  const title = quiz?.title || state?.title;

  const header = (
    <div className="flex items-center gap-3 mb-6">
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center px-3 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow"
      >
        <ChevronLeft className="w-5 h-5 mr-1" />
        {t("goBack")}
      </button>
      <div className="min-w-0">
        <h1 className="text-xl font-bold text-gray-900">{t("practiceQuiz")}</h1>
        {title && <p className="text-sm text-gray-500 truncate">{title}</p>}
      </div>
    </div>
  );

  if (status === "loading") {
    return (
      <div className="flex justify-center items-center h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (status === "missing" || status === "noAccess") {
    return (
      <div className="max-w-2xl mx-auto p-4 sm:p-6">
        {header}
        <p className="bg-white border rounded-xl p-6 text-center text-gray-600">
          {t(status === "noAccess" ? "lectureNoAccess" : "quizNotAvailable")}
        </p>
      </div>
    );
  }

  if (finished) {
    const missed = questions.map((q, i) => ({ q, i })).filter(({ q, i }) => answers[i] !== q.answer);
    return (
      <div className="max-w-2xl mx-auto p-4 sm:p-6" data-testid="quiz-summary">
        {header}
        <section className="bg-white border rounded-2xl p-6 text-center mb-6">
          <p className="text-sm text-gray-500">{t("yourScore")}</p>
          <p className="text-4xl font-bold text-gray-900 my-2" data-testid="quiz-score">
            {finished.score} / {finished.total}
          </p>
          {best && <p className="text-sm text-gray-600">{t("bestScore", { score: best.score, total: best.total })}</p>}
          <p className="text-xs text-gray-400 mt-2" data-testid="quiz-sync-state">
            {finished.sent ? t("quizAttemptSent") : t("quizAttemptSaved")}
          </p>
          <button onClick={retake} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-600 text-white">
            <RotateCcw className="w-4 h-4" /> {t("tryAgain")}
          </button>
        </section>

        {missed.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold text-gray-800">{t("questionsToRevise")}</h2>
            {missed.map(({ q, i }) => (
              <div key={q.id} className="bg-white border rounded-xl p-4">
                <p className="font-medium text-gray-900">{q.text}</p>
                <p className="text-sm text-green-700 mt-1">
                  {t("correctAnswerIs")} {q.options[q.answer]}
                </p>
                {answers[i] != null && (
                  <p className="text-sm text-red-600">
                    {t("youAnswered")} {q.options[answers[i]]}
                  </p>
                )}
                {q.explanation && <p className="text-sm text-gray-600 mt-1">{q.explanation}</p>}
                <button onClick={() => listen(q)} className="mt-2 inline-flex items-center gap-1 text-sm text-indigo-700">
                  <Headphones className="w-4 h-4" /> {t("listenToThisPart")}
                </button>
              </div>
            ))}
          </section>
        )}
      </div>
    );
  }

  const optionClass = (i) => {
    if (!answered) return "border-gray-200 hover:border-indigo-400 hover:bg-indigo-50";
    if (i === question.answer) return "border-green-500 bg-green-50 text-green-900";
    if (i === chosen) return "border-red-400 bg-red-50 text-red-900";
    return "border-gray-200 opacity-60";
  };

  return (
    <div className="max-w-2xl mx-auto p-4 sm:p-6">
      {header}
      <div className="flex items-center justify-between text-sm text-gray-500 mb-2">
        <span>{t("questionNofM", { n: index + 1, m: questions.length })}</span>
        {best && <span>{t("bestScore", { score: best.score, total: best.total })}</span>}
      </div>
      <div className="h-1.5 bg-gray-200 rounded-full mb-5">
        <div className="h-1.5 bg-indigo-600 rounded-full" style={{ width: `${(index / questions.length) * 100}%` }} />
      </div>

      <section className="bg-white border rounded-2xl p-5" data-testid="quiz-question">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">{question.text}</h2>
        <div className="space-y-2">
          {question.options.map((option, i) => (
            <button
              key={i}
              type="button"
              data-testid="quiz-option"
              disabled={answered}
              onClick={() => choose(i)}
              className={`w-full text-left px-4 py-3 rounded-xl border-2 transition ${optionClass(i)}`}
            >
              {option}
            </button>
          ))}
        </div>

        {answered && (
          <div className="mt-4" data-testid="quiz-feedback">
            <p className={`flex items-center gap-2 font-medium ${chosen === question.answer ? "text-green-700" : "text-red-600"}`}>
              {chosen === question.answer ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
              {chosen === question.answer ? t("answerRight") : t("answerWrong")}
            </p>
            {question.explanation && <p className="text-sm text-gray-700 mt-2">{question.explanation}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
              <button onClick={() => listen(question)} className="inline-flex items-center gap-1 text-sm text-indigo-700">
                <Headphones className="w-4 h-4" /> {t("listenToThisPart")}
              </button>
              <button onClick={next} className="px-5 py-2 rounded-full bg-indigo-600 text-white font-medium" data-testid="quiz-next">
                {index + 1 < questions.length ? t("nextQuestion") : t("seeScore")}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
