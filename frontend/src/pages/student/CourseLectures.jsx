import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { BACKEND_URL as backendUrl } from "../../config";
import { getCourseLectures, getCourseAudioLectures } from "../../api/student.api";
import { pickAudioUrl } from "../../lib/audio";
import { getTranscript, getNotes, getQuiz } from "../../api/lecture.api";
import { saveTranscript, saveNotesOffline, saveQuizOffline, getAllProgress, getVideoById, getLectureById, toBlob } from "../../lib/videoDB";
import QuizButton from "../../components/student/QuizButton";
import { downloadOptions, storedParts } from "../../lib/download";
import DownloadMenu from "../../components/student/DownloadMenu";
import { displayProgress } from "../../lib/progress";
import { useAuthStore } from "../../store/useAuthStore";
import ProgressBar from "../../components/student/ProgressBar";

// Saves a lecture's transcript (for offline search), AI notes and practice quiz, when ready.
// Never fails the download.
const saveTranscriptOffline = async (lectureType, lecture) => {
  if (lecture?.quiz) {
    try {
      const { data } = await getQuiz(lectureType, lecture._id, lecture.quiz.version);
      await saveQuizOffline({ ...data, title: lecture.title, best: lecture.quiz.best || null });
    } catch {
      // hidden by the teacher in the meantime
    }
  }
  if (lecture?.notes?.status === "ready") {
    try {
      const { data } = await getNotes(lectureType, lecture._id, lecture.notes.version);
      await saveNotesOffline(data);
    } catch {
      // hidden by the teacher, or not available
    }
  }
  if (lecture?.transcript?.status !== "ready") return;
  try {
    const { data } = await getTranscript(lectureType, lecture._id, lecture.transcript.version);
    await saveTranscript({
      lectureType,
      lectureId: lecture._id,
      title: lecture.title,
      version: data.version,
      language: data.language,
      segments: data.segments,
    });
  } catch (err) {
    console.warn("Transcript not saved offline:", err);
  }
};
import { ArrowLeft, BookOpen, VideoIcon } from "lucide-react";
import {
  addVideo,
  addLecture,
  getAllVideos,
  getAllLectures,
} from "../../lib/videoDB";
import VideoThumbnail from "../../components/common/VideoThumbnail";
import ThumbnailSkeleton from "../../components/common/ThumbnailSkeleton";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {AudioLectureList} from '../../components/student/AudioLectureList.jsx'

const CourseLectures = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const { t } = useTranslation();
  const authUser = useAuthStore((s) => s.authUser);

  // --- State ---
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState({});
  const [videoParts, setVideoParts] = useState(new Map()); // id → parts saved on this device (L2)
  const [lectures, setLectures] = useState([]);
  const [offlineLectures, setOfflineLectures] = useState([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [AudioLectures, setAudioLectures] = useState([]);

  const [AudioLectureloading, setAudioLectureloading] = useState(true);
  // This device's progress records (may be ahead of the server until the next sync)
  const [localProgress, setLocalProgress] = useState(new Map());

  useEffect(() => {
    getAllProgress()
      .then((records) => setLocalProgress(new Map(records.filter((r) => r.userId === authUser?._id).map((r) => [r.id, r]))))
      .catch(() => {});
  }, [authUser?._id]);
  const progressFor = (lectureType, lecture) =>
    displayProgress(lecture.progress, localProgress.get(`${lectureType}:${lecture._id}`));

  // --- Online / Offline state listeners ---
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // --- Fetch lectures and offline data ---
  useEffect(() => {
    async function fetchData() {
      try {
        let backendLectures = [];

        if (isOnline) {
          const res = await getCourseLectures(id);
          backendLectures = res.data.lectures || [];
          setLectures(backendLectures);
        }

        const dbVideos = await getAllVideos();
        const dbLectures = await getAllLectures();

        setVideoParts(new Map(dbVideos.map((v) => [v.id, storedParts(v)])));
        setOfflineLectures(dbLectures);
      } catch (error) {
        console.error("Error fetching videos:", error);
        toast.error("Failed to fetch lectures.");
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, [id, isOnline]);

  // --- Video download: full (video + text) or text only; "Add video" later keeps what's saved ---
  async function handleDownload(lecture, parts) {
    const vidId = lecture._id;
    try {
      setDownloading((prev) => ({ ...prev, [vidId]: true }));
      const existing = await getVideoById(vidId).catch(() => null);
      let blob = toBlob(existing?.blob);
      if (parts.media && !blob) blob = (await axios.get(lecture.url, { responseType: "blob" })).data;

      const record = {
        id: vidId,
        title: lecture.title || `video_${vidId}`,
        course_id: lecture.course_id || id,
        blob: blob || null,
        parts: { media: !!blob, slides: true }, // videos have no separate slides
      };
      if ((await addVideo(record)) === false) throw new Error("Storage full");
      await saveTranscriptOffline("video", lecture);

      setVideoParts((prev) => new Map(prev).set(vidId, record.parts));
      toast.success(t("savedForOffline"));
    } catch (err) {
      console.error("Download failed:", err);
      toast.error(t("downloadFailed"));
    } finally {
      setDownloading((prev) => ({ ...prev, [vidId]: false }));
    }
  }
  // ------------------- Fetch Audio Lectures -------------------

    useEffect(() => {
    const fetchAudioLectures = async () => {
      try {
        const res = await getCourseAudioLectures(id);
        console.log(res.data);
        
        setAudioLectures(res.data.lectures || []);
      } catch (e) {
        console.error("Error fetching audio lectures:", e);
      } finally {
        setAudioLectureloading(false);
      }
    };
    fetchAudioLectures();
  }, []);

  // ------------------- Download Audio Lecture Offline -------------------
  // parts: { media, slides } — full, slides + text, or text only (L2). The transcript and notes
  // are always saved. Upgrading later downloads only the parts that are missing.
  const handleOfflineDownload = async (lecture, parts = { media: true, slides: true }) => {
    try {
      setDownloading((prev) => ({ ...prev, [lecture._id]: true }));
      const existing = await getLectureById(lecture._id).catch(() => null);
      const have = storedParts(existing) || { media: false, slides: false };

      // Audio: the small Opus copy, or the original where Opus can't play
      let audio = have.media ? existing.audio : null;
      let audioMime = existing?.audioMime || lecture.audioMime;
      if (parts.media && !have.media) {
        const audioSrc = pickAudioUrl(lecture);
        const audioUrl = audioSrc.startsWith("http") ? audioSrc : `${backendUrl}${audioSrc}`;
        const audioRes = await axios.get(audioUrl, { responseType: "blob" });
        audio = audioRes.data;
        audioMime = audioRes.data.type || lecture.audioMime;
      }

      // Slides
      const slideBlobs =
        parts.slides && !have.slides
          ? await Promise.all(
              lecture.slides.map(async (slide) => {
                const url = slide.slideUrl.startsWith("http") ? slide.slideUrl : `${backendUrl}${slide.slideUrl}`;
                return (await axios.get(url, { responseType: "blob" })).data;
              })
            )
          : null;

      const lectureObj = {
        id: lecture._id,
        title: lecture.title,
        course_id: id,
        audio,
        audioMime,
        slides: lecture.slides.map((slide, i) => ({
          slideNumber: slide.slideNumber ?? i + 1,
          startTime: slide.startTime,
          blob: slideBlobs?.[i] ?? existing?.slides?.[i]?.blob ?? null,
        })),
        parts: { media: have.media || !!parts.media, slides: have.slides || !!parts.slides },
      };
      if ((await addLecture(lectureObj)) === false) throw new Error("Storage full");
      await saveTranscriptOffline("audio", lecture);
      setOfflineLectures((prev) => [...prev.filter((l) => l.id !== lectureObj.id), lectureObj]);
      toast.success(t("savedForOffline"));
    } catch (err) {
      console.error("Download lecture failed:", err);
      toast.error(t("downloadFailed"));
    } finally {
      setDownloading((prev) => ({ ...prev, [lecture._id]: false }));
    }
  };


  return (
    <div className="bg-gray-50 p-6 space-y-6">
      <div>
        <button
          onClick={() => navigate("/student")}
          type="button"
          className="flex cursor-pointer bg-blue-700 text-amber-50 p-1 rounded-md items-center gap-2"
        >
          <ArrowLeft />
          Back to Course
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-medium">Course Lectures</h1>
        <p className="text-sm text-gray-400">
          Access all recorded lectures and course materials
        </p>
      </div>

              {/* Audio Lectures (Online) */}
        <AudioLectureList
          AudioLectureloading={AudioLectureloading}
          handleOfflineDownload={handleOfflineDownload}
          AudioLectures={AudioLectures}
          offlineLectures={offlineLectures} // <-- pass offline lectures
          downloading={downloading} // <-- pass downloading state
          progressFor={(lecture) => progressFor("audio", lecture)}
        />

      {lectures && (
        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
              <VideoIcon className="w-5 h-5 text-indigo-600" />
              {t("onlineLibrary")}
            </h2>
            <span className="text-sm text-gray-500">
              {t("lectureCount", { count: lectures.length })}
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-white border rounded-2xl shadow-sm overflow-hidden"
                >
                  <ThumbnailSkeleton />
                </div>
              ))}
            </div>
          ) : lectures.length === 0 ? (
            <div className="text-center py-20 bg-white border rounded-2xl shadow-sm">
              <p className="text-lg text-gray-600">{t("noOnlineLectures")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {lectures.map((video) => {
                return (
                  <div
                    key={video._id}
                    className="bg-white border rounded-2xl shadow-sm overflow-hidden flex flex-col"
                  >
                    <VideoThumbnail url={video.url} title={video.title} />
                    <div className="p-5 flex flex-col flex-grow">
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <h3 className="font-medium text-gray-800 line-clamp-2 flex-1">
                          {video.title}
                        </h3>
                        <span className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-blue-700 bg-blue-100 rounded-full">
                          <BookOpen className="w-3 h-3" />
                          {video.course_name}
                        </span>
                      </div>
                      <ProgressBar {...progressFor("video", video)} className="mb-4" />
                      <QuizButton lectureType="video" lectureId={video._id} title={video.title} quiz={video.quiz} className="mb-4 self-start" />

                      <div className="mt-auto flex gap-3">
                        <button
                          onClick={() => navigate(`/student/video/${video._id}`)}
                          className="flex-1 cursor-pointer bg-indigo-600 hover:bg-indigo-700 text-white py-2 px-4 rounded-full font-medium shadow-sm transition text-center"
                        >
                          {t("watch")}
                        </button>
                        <DownloadMenu
                          lectureType="video"
                          lecture={video}
                          options={downloadOptions("video", video)}
                          stored={videoParts.get(video._id) || null}
                          busy={!!downloading[video._id]}
                          onDownload={(parts) => handleDownload(video, parts)}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default CourseLectures;
