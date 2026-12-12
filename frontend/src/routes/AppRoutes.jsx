import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";
import ProtectedRoute from "./ProtectedRoute";

import LoginPage from "../pages/auth/LoginPage";
import SignUpPage from "../pages/auth/SignUpPage";
import VerifyEmailPage from "../pages/auth/VerifyEmailPage";
import ForgotPasswordPage from "../pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "../pages/auth/ResetPasswordPage";
import ChangePasswordPage from "../pages/account/ChangePasswordPage";
import OfflineDownloads from "../pages/OfflineDownloads";

import AdminDashboard from "../pages/admin/AdminDashboard";
import DepartmentDetails from "../pages/admin/DepartmentDetails";

import TeacherDashboard from "../pages/teacher/TeacherDashboard";
import ManageLiveClasses from "../pages/teacher/ManageLiveClasses";
import VideoBroadcast from "../pages/teacher/VideoBroadcast";
import SlideSyncUpload from "../pages/teacher/SlideSyncUpload";
import ManageAudioLive from "../pages/teacher/ManageAudioLive";
import AudioBroadcast from "../pages/teacher/AudioBroadcast";
import LectureReview from "../pages/teacher/LectureReview";
import LectureNotesEditor from "../pages/teacher/LectureNotesEditor";

import StudentDashboard from "../pages/student/StudentDashboard";
import LiveClasses from "../pages/student/LiveClasses";
import LiveClassViewer from "../pages/student/LiveClassViewer";
import CourseLectures from "../pages/student/CourseLectures";
import AudioLecturePlayer from "../pages/student/AudioLecturePlayer";
import AudioClassViewer from "../pages/student/AudioClassViewer";
import VideoLecturePage from "../pages/student/VideoLecturePage";
// Loaded on demand (and precached by the service worker, so they open offline too)
const QuizPage = lazy(() => import("../pages/student/QuizPage"));
const QuizEditor = lazy(() => import("../pages/teacher/QuizEditor"));
const CourseInsights = lazy(() => import("../pages/teacher/CourseInsights"));

const HOME_BY_ROLE = {
  Teacher: "/teacher",
  Admin: "/admin",
  Student: "/student",
};

// [path, role, page]
const PROTECTED_ROUTES = [
  // Student
  ["/student", "Student", <StudentDashboard />],
  ["/student/live", "Student", <LiveClasses />],
  ["/student/live-class/:id", "Student", <LiveClassViewer />],
  ["/student/lectures/:id", "Student", <CourseLectures />],
  ["/student/Audiolecture/:id", "Student", <AudioLecturePlayer />],
  ["/student/audio-class/:id", "Student", <AudioClassViewer />],
  ["/student/video/:id", "Student", <VideoLecturePage />],
  ["/student/quiz/:lectureType/:id", "Student", <QuizPage />],

  // Teacher
  ["/teacher", "Teacher", <TeacherDashboard />],
  ["/teacher/live", "Teacher", <ManageLiveClasses />],
  ["/teacher/class/:id/broadcast", "Teacher", <VideoBroadcast />],
  ["/teacher/slideaudio", "Teacher", <SlideSyncUpload />],
  ["/teacher/class/:id/Slidebroadcast", "Teacher", <AudioBroadcast />],
  ["/teacher/slide-audiolive", "Teacher", <ManageAudioLive />],
  ["/teacher/lectures/:id/review", "Teacher", <LectureReview />],
  ["/teacher/lectures/:lectureType/:id/notes", "Teacher", <LectureNotesEditor />],
  ["/teacher/lectures/:lectureType/:id/quiz", "Teacher", <QuizEditor />],
  ["/teacher/courses/:courseId/insights", "Teacher", <CourseInsights />],

  // Admin
  ["/admin", "Admin", <AdminDashboard />],
  ["/admin/departments/:id", "Admin", <DepartmentDetails />],

  // Any logged-in user
  ["/account/password", ["Student", "Teacher", "Admin"], <ChangePasswordPage />],
];

export default function AppRoutes() {
  const authUser = useAuthStore((state) => state.authUser);

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route
        path="/login"
        element={
          authUser ? (
            <Navigate to={HOME_BY_ROLE[authUser.role] || "/login"} replace />
          ) : (
            <LoginPage />
          )
        }
      />

      {PROTECTED_ROUTES.map(([path, role, page]) => (
        <Route
          key={path}
          path={path}
          element={
            <ProtectedRoute role={role}>
              <Suspense fallback={null}>{page}</Suspense>
            </ProtectedRoute>
          }
        />
      ))}

      <Route path="/offline-downloads" element={<OfflineDownloads />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/verify/:token" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
      <Route path="*" element={<OfflineDownloads />} />
    </Routes>
  );
}
