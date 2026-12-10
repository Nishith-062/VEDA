import { useEffect, useState } from "react";
import { getMyCourses } from "../api/teacher.api";

// Loads the teacher's courses and tracks the chosen one.
// With exactly one course it is chosen automatically.
export default function useCoursePicker() {
  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getMyCourses()
      .then((res) => {
        const list = res.data.courses || [];
        setCourses(list);
        if (list.length === 1) setCourseId(list[0]._id);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  return { courses, courseId, setCourseId, loading, failed };
}
