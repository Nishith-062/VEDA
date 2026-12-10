import { useTranslation } from "react-i18next";

// Course dropdown for teacher upload/schedule forms. Use with hooks/useCoursePicker.
export default function CourseSelect({ picker, className = "" }) {
  const { t } = useTranslation();
  const { courses, courseId, setCourseId, loading } = picker;

  if (!loading && courses.length === 0) {
    return <p className={`text-sm text-red-600 ${className}`}>{t("noCourseAssigned")}</p>;
  }

  return (
    <div className={className}>
      <label className="block mb-2 font-medium text-gray-700">{t("courseLabel")}</label>
      <select
        value={courseId}
        onChange={(e) => setCourseId(e.target.value)}
        disabled={loading || courses.length === 1}
        required
        className="w-full px-4 py-2 border rounded-lg bg-white"
      >
        <option value="">{loading ? "…" : t("coursePlaceholder")}</option>
        {courses.map((c) => (
          <option key={c._id} value={c._id}>
            {c.course_name}
          </option>
        ))}
      </select>
    </div>
  );
}
