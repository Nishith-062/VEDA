import React, { useEffect, useState } from "react";
import { useAuthStore } from "../../store/useAuthStore";
import { useTranslation } from "react-i18next";
import { getColleges } from "../../api/public.api";

const MIN_PASSWORD_LENGTH = 8;

const SignUpPage = () => {
  const { t } = useTranslation();
  const { signup, isSigningUp } = useAuthStore();
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "Student",
    college_id: "",
    department_id: "",
    course_name: "",
    description: "",
  });
  const [colleges, setColleges] = useState([]);

  const [message, setMessage] = useState(""); // success/error
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    getColleges()
      .then((res) => setColleges(res.data.colleges || []))
      .catch(() => {
        setMessage(t("ScollegesLoadFailed"));
        setIsError(true);
      });
  }, [t]);

  const departments = colleges.find((c) => c._id === formData.college_id)?.departments || [];

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === "role" && value !== "Teacher" ? { course_name: "", description: "" } : {}),
      ...(name === "college_id" ? { department_id: "" } : {}),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");
    setIsError(false);

    if (formData.password.length < MIN_PASSWORD_LENGTH) {
      setMessage(t("accPasswordTooShort"));
      setIsError(true);
      return;
    }

    if (formData.role === "Teacher" && !formData.course_name.trim()) {
      setMessage(t("SenterCourseName"));
      setIsError(true);
      return;
    }

    try {
      // The server works out the college from the department, so only the department is sent
      const { college_id: _college, ...payload } = formData;
      const res = await signup(payload);

      setMessage(res?.pendingApproval ? t("SteacherPendingCreated") : t("ScheckEmailToVerify"));
      setIsError(false);
    } catch (err) {
      const { status, data } = err?.response || {};
      setMessage(status === 429 ? t("accTooManyRequests") : data?.message || t("SsignupFailed"));
      setIsError(true);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white p-8 rounded-lg shadow-lg w-full max-w-md">
        <h2 className="text-2xl font-bold mb-6 text-center">{t("ScreateAccount")}</h2>

        {message && (
          <div
            className={`p-3 rounded mb-4 text-center ${
              isError ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
            }`}
          >
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-gray-700 mb-1">{t('SfullName')}</label>
            <input
              type="text"
              name="fullName"
              value={formData.fullName}
              onChange={handleChange}
              placeholder={t("SfullNamePlaceholder")}
              className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              required
            />
          </div>

          <div>
            <label className="block text-gray-700 mb-1">{t("Semail")}</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder={t("SemailPlaceholder")}
              className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              required
            />
          </div>

          <div>
            <label className="block text-gray-700 mb-1">{t("Spassword")}</label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder={t("SpasswordPlaceholder")}
              className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
            <p className="text-xs text-gray-500 mt-1">{t("accPasswordRule")}</p>
          </div>

          <div>
            <label className="block text-gray-700 mb-1">{t("Srole")}</label>
            <select
              name="role"
              value={formData.role}
              onChange={handleChange}
              className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              required
            >
              <option value="Student">{t("Sstudent")}</option>
              <option value="Teacher">{t("Steacher")}</option>
            </select>
            {formData.role === "Teacher" && (
              <p className="text-xs text-gray-500 mt-1">{t("SteacherApprovalNote")}</p>
            )}
          </div>

          <div>
            <label className="block text-gray-700 mb-1">{t("ScollegeLabel")}</label>
            <select
              name="college_id"
              value={formData.college_id}
              onChange={handleChange}
              className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              required
            >
              <option value="">{t("ScollegePlaceholder")}</option>
              {colleges.map((c) => (
                <option key={c._id} value={c._id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-gray-700 mb-1">{t("SdepartmentLabel")}</label>
            <select
              name="department_id"
              value={formData.department_id}
              onChange={handleChange}
              className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              disabled={!formData.college_id}
              required
            >
              <option value="">{t("SdepartmentPlaceholder")}</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </select>
          </div>

          {formData.role === "Teacher" && (
            <>
              <div>
                <label className="block text-gray-700 mb-1">{t("ScourseName")}</label>
                <input
                  type="text"
                  name="course_name"
                  value={formData.course_name}
                  onChange={handleChange}
                  placeholder={t("ScourseNamePlaceholder")}
                  className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
                  required
                />
              </div>

              <div>
                <label className="block text-gray-700 mb-1">{t("ScourseDescription")}</label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleChange}
                  placeholder={t("ScourseDescriptionPlaceholder")}
                  className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            className={`w-full py-2 rounded-lg font-semibold transition-colors ${
              isSigningUp
                ? "bg-gray-400 cursor-not-allowed"
                : "bg-blue-500 hover:bg-blue-600 text-white"
            }`}
            disabled={isSigningUp}
          >
            {isSigningUp ? t("SsigningUp") : t("SsignUp")}
          </button>
        </form>

        <p className="text-center text-gray-500 mt-4">
          {t("SalreadyHaveAccount")}{" "}
          <a href="/login" className="text-blue-500 hover:underline">
            {t("SlogIn")}
          </a>
        </p>
      </div>
    </div>
  );
};

export default SignUpPage;
