import { useEffect, useState } from "react";
import { Check, X, UserCheck } from "lucide-react";
import toast from "react-hot-toast";
import * as adminApi from "../../api/admin.api";

// Teachers who signed up themselves and are waiting for this college's approval.
export default function PendingTeachers() {
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    adminApi
      .getPendingTeachers()
      .then((res) => setTeachers(res.data.teachers || []))
      .catch(() => toast.error("Could not load pending teachers."))
      .finally(() => setLoading(false));
  }, []);

  const decide = async (teacher, approve) => {
    if (!approve && !window.confirm(`Reject ${teacher.fullName}'s request? Their account will be removed.`)) return;
    setBusyId(teacher._id);
    try {
      await (approve ? adminApi.approveTeacher(teacher._id) : adminApi.rejectTeacher(teacher._id));
      setTeachers((list) => list.filter((t) => t._id !== teacher._id));
      toast.success(approve ? `${teacher.fullName} approved` : "Request rejected");
    } catch (err) {
      toast.error(err.response?.data?.message || "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading || teachers.length === 0) return null;

  return (
    <section className="mb-12 rounded-xl border border-amber-200 bg-amber-50 p-6">
      <div className="flex items-center gap-2 mb-4">
        <UserCheck className="h-5 w-5 text-amber-700" />
        <h2 className="text-lg font-semibold text-gray-900">
          Teachers waiting for approval ({teachers.length})
        </h2>
      </div>
      <ul className="divide-y divide-amber-200">
        {teachers.map((t) => (
          <li key={t._id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium text-gray-900">{t.fullName}</p>
              <p className="text-sm text-gray-600">
                {t.email} · {t.department_name || "—"}
                {t.course_name && <> · course: {t.course_name}</>}
              </p>
              {!t.isVerified && <p className="text-xs text-amber-700">Email not verified yet</p>}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => decide(t, true)}
                disabled={busyId === t._id}
                className="flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" /> Approve
              </button>
              <button
                onClick={() => decide(t, false)}
                disabled={busyId === t._id}
                className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                <X className="h-4 w-4" /> Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
