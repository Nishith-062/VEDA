import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ListChecks } from "lucide-react";
import { quizPath } from "../../lib/quiz";

// A5 — "Practice quiz (8) · Best 6/8" on lecture cards, in the player and in the offline library.
// quiz: { questions, best? } from the lecture list, or the copy saved on this device.
export default function QuizButton({ lectureType, lectureId, title, quiz, className = "" }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  if (!quiz) return null;
  const count = quiz.questions?.length ?? quiz.questions;
  return (
    <button
      type="button"
      data-testid="quiz-button"
      onClick={() => navigate(quizPath(lectureType, lectureId), { state: { title, best: quiz.best || null } })}
      className={`inline-flex items-center justify-center gap-1.5 text-sm px-3 py-1.5 rounded-full border border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 ${className}`}
    >
      <ListChecks className="w-4 h-4" />
      {t("practiceQuizN", { count })}
      {quiz.best && <span className="text-xs text-emerald-700">· {t("bestShort", { score: quiz.best.score, total: quiz.best.total })}</span>}
    </button>
  );
}
