import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { ChevronLeft, Loader2, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { getQuizDraft, saveQuizDraft, publishQuiz, setQuizHidden, generateQuizDraft } from "../../api/lecture.api";
import { blankQuestion, canPublish, questionErrors, LIMITS } from "../../lib/quiz";
import { formatTime } from "../../lib/time";

// A5 — the teacher reviews the AI quiz draft: edit, choose the right answer, delete, add,
// listen to the part a question is about, then publish. Students only ever see what is published.
export default function QuizEditor() {
  const { lectureType, id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [view, setView] = useState(null); // the server's editor view
  const [questions, setQuestions] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const mediaRef = useRef(null);

  const apply = useCallback((data) => {
    setView(data);
    setQuestions(data.draft.map((q) => ({ ...q, options: [...q.options] })));
    setDirty(false);
  }, []);

  const load = useCallback(
    () =>
      getQuizDraft(lectureType, id)
        .then(({ data }) => apply(data))
        .catch(() => toast.error(t("accGenericError"))),
    [lectureType, id, apply, t]
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!view) {
    return (
      <div className="flex justify-center p-16">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  const change = (index, update) => {
    setQuestions((list) => list.map((q, i) => (i === index ? { ...q, ...update(q) } : q)));
    setDirty(true);
  };
  const remove = (index) => {
    setQuestions((list) => list.filter((_, i) => i !== index));
    setDirty(true);
  };
  const add = () => {
    const at = mediaRef.current?.currentTime;
    setQuestions((list) => [...list, { ...blankQuestion(), ...(at > 0 ? { startTime: Math.floor(at) } : {}) }]);
    setDirty(true);
  };
  const playPart = (seconds) => {
    const media = mediaRef.current;
    if (!media || !Number.isFinite(seconds)) return;
    media.currentTime = seconds;
    media.play().catch(() => {});
  };

  const run = async (action, success) => {
    setBusy(true);
    try {
      const { data } = await action();
      apply(data);
      if (success) toast.success(success);
    } catch (err) {
      toast.error(err?.response?.data?.message || t("accGenericError"));
    } finally {
      setBusy(false);
    }
  };

  const valid = canPublish(questions);
  const save = () => run(() => saveQuizDraft(lectureType, id, questions), t("quizSaved"));
  const publish = () => run(() => publishQuiz(lectureType, id, questions), t("quizPublished"));
  const toggleHidden = () =>
    run(() => setQuizHidden(lectureType, id, view.status !== "hidden"), view.status === "hidden" ? t("quizShownNow") : t("quizHiddenNow"));
  const regenerate = () => {
    if (questions.length && !window.confirm(t("confirmNewQuizDraft"))) return;
    run(() => generateQuizDraft(lectureType, id), t("quizDrafting"));
  };

  const statusLabel =
    view.status === "published"
      ? t("quizStatus_published", { version: view.published.version })
      : t(`quizStatus_${view.status}`);
  const field = "w-full px-3 py-2 border rounded-lg text-sm";
  const MediaTag = lectureType === "audio" ? "audio" : "video";

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
      <button onClick={() => navigate(-1)} className="inline-flex items-center text-blue-600">
        <ChevronLeft className="w-5 h-5" /> {t("back")}
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t("quizEditor")}</h1>
          <p className="text-sm text-gray-500">{view.lecture.title}</p>
          <p className="text-sm mt-1" data-testid="quiz-status">
            <span className="font-medium text-gray-800">{statusLabel}</span>
            {view.published && view.draftChanged && <span className="text-amber-700"> · {t("quizUnpublishedChanges")}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {view.published && (
            <button onClick={toggleHidden} disabled={busy} className="px-3 py-1.5 border rounded-lg text-sm">
              {view.status === "hidden" ? t("showQuizToStudents") : t("hideQuizFromStudents")}
            </button>
          )}
          <button onClick={regenerate} disabled={busy || view.generating} className="px-3 py-1.5 border rounded-lg text-sm inline-flex items-center gap-1">
            <RefreshCw className="w-4 h-4" /> {t("makeNewQuizDraft")}
          </button>
        </div>
      </div>

      {view.generating && (
        <p className="bg-blue-50 text-blue-800 border border-blue-200 rounded-lg p-3 text-sm flex items-center justify-between gap-3">
          {t("quizDraftingHelp")}
          <button onClick={load} className="underline whitespace-nowrap">{t("refresh")}</button>
        </p>
      )}
      {view.error && !view.generating && !questions.length && (
        <p className="bg-red-50 text-red-800 border border-red-200 rounded-lg p-3 text-sm">
          {t("quizDraftFailed")} {view.error}
        </p>
      )}
      <p className="text-sm text-gray-600">{t("quizEditorHelp")}</p>

      {view.lecture.mediaUrl && (
        <MediaTag ref={mediaRef} src={view.lecture.mediaUrl} controls preload="none" className="w-full rounded-lg bg-black/5" />
      )}

      {questions.map((q, index) => {
        const errors = questionErrors(q);
        return (
          <section key={q.id} className="bg-white border rounded-xl p-4 space-y-3" data-testid="quiz-editor-question">
            <header className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-gray-800">
                {t("questionN", { n: index + 1 })}
                {q.source === "ai" && <span className="ml-2 text-xs font-normal text-indigo-600">{t("aiWritten")}</span>}
              </h2>
              <div className="flex items-center gap-2">
                {Number.isFinite(q.startTime) && view.lecture.mediaUrl && (
                  <button onClick={() => playPart(q.startTime)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-indigo-50 text-indigo-700">
                    <Play className="w-3.5 h-3.5" /> {t("playThisPart")} {formatTime(q.startTime)}
                    {q.slideNumber != null && ` · ${t("slideN", { n: q.slideNumber })}`}
                  </button>
                )}
                <button onClick={() => remove(index)} aria-label={t("deleteQuestion")} className="p-1.5 text-red-600 hover:bg-red-50 rounded">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </header>

            <textarea
              value={q.text}
              maxLength={LIMITS.text + 50}
              onChange={(e) => change(index, () => ({ text: e.target.value }))}
              placeholder={t("questionText")}
              rows={2}
              className={field}
            />
            <fieldset className="space-y-2">
              <legend className="text-xs text-gray-500 mb-1">{t("chooseRightAnswer")}</legend>
              {q.options.map((option, i) => (
                <label key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`answer-${q.id}`}
                    checked={q.answer === i}
                    onChange={() => change(index, () => ({ answer: i }))}
                  />
                  <input
                    value={option}
                    maxLength={LIMITS.option + 50}
                    onChange={(e) => change(index, (cur) => ({ options: cur.options.map((o, j) => (j === i ? e.target.value : o)) }))}
                    placeholder={t("optionN", { n: i + 1 })}
                    className={`${field} ${q.answer === i ? "border-green-500" : ""}`}
                  />
                </label>
              ))}
            </fieldset>
            <textarea
              value={q.explanation}
              maxLength={LIMITS.explanation + 50}
              onChange={(e) => change(index, () => ({ explanation: e.target.value }))}
              placeholder={t("explanationPlaceholder")}
              rows={2}
              className={field}
            />
            {errors.length > 0 && (
              <ul className="text-xs text-red-600 list-disc pl-5">
                {errors.map((code) => (
                  <li key={code}>{t(`quizError_${code}`, { limit: LIMITS })}</li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {questions.length < LIMITS.questions && (
        <button onClick={add} className="w-full py-3 border-2 border-dashed rounded-xl text-gray-600 inline-flex items-center justify-center gap-2 hover:bg-gray-50">
          <Plus className="w-4 h-4" /> {t("addQuestion")}
        </button>
      )}

      {/* pr-40 keeps the buttons clear of the floating chat button (bottom right) */}
      <div className="sticky bottom-0 bg-gray-50/95 py-3 pr-40 flex flex-wrap items-center justify-end gap-3 border-t">
        {!valid && questions.length > 0 && <span className="text-xs text-red-600 mr-auto">{t("quizFixBeforePublish")}</span>}
        <button onClick={save} disabled={busy || !dirty || !questions.every((q) => !questionErrors(q).length)} className="px-4 py-2 border rounded-lg disabled:opacity-50">
          {t("saveDraft")}
        </button>
        <button
          onClick={publish}
          disabled={busy || !valid || (!dirty && view.published && !view.draftChanged)}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white disabled:opacity-50"
          data-testid="quiz-publish"
        >
          {view.published ? t("publishNewVersion") : t("publishQuiz")}
        </button>
      </div>
    </div>
  );
}
