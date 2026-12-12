import { useTranslation } from "react-i18next";
import { NotebookPen } from "lucide-react";

// AI notes under the audio player: summary, key points, and notes for the slide on screen.
export default function NotesPanel({ notes, slideNumber }) {
  const { t } = useTranslation();
  const forSlide = notes.sections?.find((s) => s.slideNumber === slideNumber)?.points || [];

  return (
    <div className="bg-white rounded-xl shadow-xl p-6 border border-gray-200 text-sm">
      <h2 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4 flex items-center">
        <NotebookPen className="inline w-5 h-5 mr-2 text-blue-600" />
        {t("notes")}
      </h2>

      {forSlide.length > 0 && (
        <section className="mb-4">
          <h3 className="font-medium text-gray-700 mb-1">{t("notesForThisSlide", { n: slideNumber })}</h3>
          <ul className="list-disc pl-5 space-y-1 text-gray-800">
            {forSlide.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </section>
      )}

      <section className="mb-4">
        <h3 className="font-medium text-gray-700 mb-1">{t("summary")}</h3>
        <p className="text-gray-800 whitespace-pre-line">{notes.summary}</p>
      </section>

      {notes.keyPoints?.length > 0 && (
        <section>
          <h3 className="font-medium text-gray-700 mb-1">{t("keyPoints")}</h3>
          <ul className="list-disc pl-5 space-y-1 text-gray-800">
            {notes.keyPoints.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </section>
      )}

      <p className="mt-3 text-xs text-gray-400">{notes.editedByTeacher ? t("notesEditedByTeacher") : t("notesAiNote")}</p>
    </div>
  );
}
