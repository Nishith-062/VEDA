import React, { useEffect, useState } from "react";
import { getAllVideos, getAllLectures, getAllStoredQuizzes } from "../lib/videoDB";
import QuizButton from "../components/student/QuizButton";
import { useNavigate } from "react-router-dom";
import { CheckCircle, Video as VideoIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import OfflineSearch from "../components/student/OfflineSearch";
import { storedParts } from "../lib/download";

// L2 — a lecture saved without its audio/video opens in reading mode
const TextOnlyBadge = ({ label }) => (
  <span className="self-start mb-2 text-xs font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
    {label}
  </span>
);

export default function OfflineDownloads() {
  const [videos, setVideos] = useState([]);
  const [audioLectures, setAudioLectures] = useState([]);
  const [quizzes, setQuizzes] = useState(new Map()); // "<type>:<id>" → quiz saved with the download (A5)
  const navigate = useNavigate();
  const { t } = useTranslation();

  useEffect(() => {
    getAllStoredQuizzes()
      .then((list) => setQuizzes(new Map((list || []).map((q) => [q.id, q]))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const vids = (await getAllVideos()) || [];
        setVideos(vids);
      } catch (err) {
        console.error("❌ Failed to read local videos", err);
      }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const lectures = (await getAllLectures()) || [];
        setAudioLectures(lectures);
      } catch (err) {
        console.error("❌ Failed to read local audio lectures", err);
      }
    })();
  }, []);

  const totalCount = videos.length + audioLectures.length;

  // Search result tapped: open the audio lecture at that moment, or seek the video on this page
  const openResult = ({ lectureType, lectureId, start }) => {
    if (lectureType === "audio") {
      navigate(`/student/Audiolecture/${lectureId}?t=${Math.floor(start)}`);
      return;
    }
    navigate(`/student/video/${lectureId}?t=${Math.floor(start)}`);
  };

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <CheckCircle className="w-5 h-5 text-green-600" />
          {t("offlineLibrary")}
        </h1>
        <span className="text-sm text-gray-500">
          {totalCount} {t("lectureCount", { count: totalCount })}
        </span>
      </div>

      {!navigator.onLine && (
        <div className="mb-4 text-yellow-600 text-sm font-medium">
          {t("offlineNotice")}
        </div>
      )}

      {navigator.onLine && (
        <button
          className="bg-blue-600 p-1.5 rounded-sm cursor-pointer text-white mb-4"
          onClick={() => navigate("/login")}
        >
          {t("home") || "Home"}
        </button>
      )}

      <OfflineSearch onOpen={openResult} />

      {totalCount === 0 ? (
        <p className="text-gray-500 text-center mt-10">
          {t("noOfflineLectures") || "No offline lectures found."}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Offline Videos */}
          {/* Videos open in the video page, which records progress and shows notes (V1) */}
          {videos.map((video) => {
            const hasMedia = storedParts(video).media;
            return (
              <div key={video.id} className="bg-white border rounded-2xl p-4 shadow-sm flex flex-col">
                <div className="w-full h-40 rounded-lg mb-3 bg-gray-100 flex items-center justify-center">
                  <VideoIcon className="w-10 h-10 text-indigo-400" />
                </div>
                {!hasMedia && <TextOnlyBadge label={t("savedTextOnly")} />}
                <h2 className="font-semibold text-gray-800 line-clamp-2 mb-4">
                  {video.title || t("untitledVideo")}
                </h2>
                <QuizButton lectureType="video" lectureId={video.id} title={video.title} quiz={quizzes.get(`video:${video.id}`)} className="mb-3 self-start" />
                <button
                  onClick={() => navigate(`/student/video/${video.id}`)}
                  className="mt-auto bg-indigo-600 hover:bg-indigo-700 text-white py-2 rounded-full shadow-sm transition"
                >
                  {hasMedia ? t("watch") : t("readMode")}
                </button>
              </div>
            );
          })}

          {/* Offline Audio + Slide Lectures */}
          {audioLectures.map((lecture) => (
            <div
              key={lecture.id || lecture._id}
              className="bg-white border rounded-2xl p-4 shadow-sm flex flex-col"
            >
              {lecture.slides?.[0]?.blob && (
                <img
                  src={URL.createObjectURL(lecture.slides[0].blob)}
                  alt="Slide"
                  className="w-full h-40 object-cover rounded-lg mb-3"
                  onLoad={(e) => URL.revokeObjectURL(e.currentTarget.src)}
                />
              )}
              {!storedParts(lecture).media && (
                <TextOnlyBadge label={storedParts(lecture).slides ? t("savedSlidesText") : t("savedTextOnly")} />
              )}
              <h3 className="font-semibold text-gray-800 line-clamp-2 mb-4">
                {lecture.title || t("untitledLecture")}
              </h3>
              <QuizButton
                lectureType="audio"
                lectureId={lecture.id || lecture._id}
                title={lecture.title}
                quiz={quizzes.get(`audio:${lecture.id || lecture._id}`)}
                className="mb-3 self-start"
              />
              <button
                onClick={() =>
                  navigate(`/student/Audiolecture/${lecture.id || lecture._id}`)
                }
                className="mt-auto bg-indigo-600 hover:bg-indigo-700 text-white py-2 rounded-full shadow-sm transition"
              >
                {storedParts(lecture).media ? t("listen") : t("readMode")}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
