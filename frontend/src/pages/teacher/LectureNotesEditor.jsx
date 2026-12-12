import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { ChevronLeft, Loader2 } from "lucide-react";
import { getNotes, updateNotes, setNotesHidden } from "../../api/lecture.api";
import { formatTime } from "../../lib/time";

const toLines = (list) => (list || []).join("\n");
const fromLines = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

// A2 — the teacher corrects or hides the AI notes students see.
export default function LectureNotesEditor() {
  const { lectureType, id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [notes, setNotes] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getNotes(lectureType, id)
      .then(({ data }) => {
        setNotes(data);
        setForm({
          summary: data.summary,
          keyPoints: toLines(data.keyPoints),
          sections: data.sections.map((s) => toLines(s.points)),
        });
      })
      .catch(() => toast.error(t("accGenericError")));
  }, [lectureType, id, t]);

  if (!form)
    return (
      <div className="flex justify-center p-16">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await updateNotes(lectureType, id, {
        summary: form.summary,
        keyPoints: fromLines(form.keyPoints),
        sections: form.sections.map((text) => ({ points: fromLines(text) })),
      });
      setNotes(data);
      toast.success(t("notesSaved"));
    } catch {
      toast.error(t("accGenericError"));
    } finally {
      setSaving(false);
    }
  };

  const toggleHidden = async () => {
    try {
      const { data } = await setNotesHidden(lectureType, id, !notes.hidden);
      setNotes((n) => ({ ...n, hidden: data.hidden }));
      toast.success(data.hidden ? t("notesHiddenNow") : t("notesVisibleNow"));
    } catch {
      toast.error(t("accGenericError"));
    }
  };

  const area = "w-full px-3 py-2 border rounded-lg text-sm";

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
      <button onClick={() => navigate(-1)} className="inline-flex items-center text-blue-600">
        <ChevronLeft className="w-5 h-5" /> {t("back")}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">{t("editNotes")}</h1>
        <button onClick={toggleHidden} className="px-3 py-1.5 border rounded-lg text-sm">
          {notes.hidden ? t("showNotesToStudents") : t("hideNotesFromStudents")}
        </button>
      </div>
      {notes.hidden && <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">{t("notesHiddenBanner")}</p>}
      <p className="text-sm text-gray-500">{t("notesEditHelp")}</p>

      <label className="block">
        <span className="font-medium text-gray-700">{t("summary")}</span>
        <textarea rows={4} className={area} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
      </label>
      <label className="block">
        <span className="font-medium text-gray-700">{t("keyPoints")}</span>
        <textarea rows={6} className={area} value={form.keyPoints} onChange={(e) => setForm({ ...form, keyPoints: e.target.value })} />
      </label>
      {notes.sections.map((s, i) => (
        <label key={i} className="block">
          <span className="font-medium text-gray-700">
            {s.slideNumber ? t("slideN", { n: s.slideNumber }) : t("partAt", { time: formatTime(s.startTime) })}
          </span>
          <textarea
            rows={3}
            className={area}
            value={form.sections[i]}
            onChange={(e) => setForm({ ...form, sections: form.sections.map((v, k) => (k === i ? e.target.value : v)) })}
          />
        </label>
      ))}
      <button onClick={save} disabled={saving} className="px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
        {saving ? t("accSaving") : t("saveNotes")}
      </button>
    </div>
  );
}
