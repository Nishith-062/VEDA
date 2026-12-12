import { VideoIcon } from "lucide-react";
import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { BACKEND_URL as backendUrl } from "../../config";
import ProgressBar from "./ProgressBar";
import DownloadMenu from "./DownloadMenu";
import { downloadOptions, storedParts } from "../../lib/download";
import { pickAudioUrl } from "../../lib/audio";
import QuizButton from "./QuizButton";

export const AudioLectureList = ({
  AudioLectures = [],
  handleOfflineDownload,
  AudioLectureloading = false,
  offlineLectures = [],
  downloading = {},
  progressFor = () => ({}),
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  // What is already on this device, per lecture (L2: full, slides + text, or text only)
  const stored = new Map((offlineLectures || []).map((l) => [l.id, storedParts(l)]));

  return (
    <section>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold text-gray-750 flex items-center gap-2">
          <VideoIcon className="w-5 h-5 text-blue-600" />
          {t("audioSlideLectures")}
        </h2>
      </div>

      {AudioLectureloading ? (
        <div className="text-center py-10 bg-white border rounded-2xl shadow-sm">
          <p>{t("loadingAudioLectures") || "Loading Audio Lectures..."}</p>
        </div>
      ) : AudioLectures.length === 0 ? (
        <p>{t("noAudioLectures") || "No Audio Lectures Uploaded"}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 p-3">
          {AudioLectures.map((lecture) => {
            const audioOpts = { usesOriginalAudio: pickAudioUrl(lecture) !== lecture.audio };

            return (
              <div
                key={lecture._id}
                className="bg-white border rounded-2xl p-1 shadow-sm flex flex-col"
              >
                {lecture.slides?.[0] && (
                  <img
                    src={
                      lecture.slides[0].slideUrl.startsWith("http")
                        ? lecture.slides[0].slideUrl
                        : `${backendUrl}${lecture.slides[0].slideUrl}`
                    }
                    alt="First Slide"
                    className="w-full h-40 rounded-lg object-cover"
                  />
                )}

                <h3 className="font-medium text-gray-800 mb-2 p-4">
                  {lecture.title}
                </h3>
                <ProgressBar {...progressFor(lecture)} className="px-4" />
                {lecture.quiz && (
                  <div className="px-4 mt-3">
                    <QuizButton lectureType="audio" lectureId={lecture._id} title={lecture.title} quiz={lecture.quiz} />
                  </div>
                )}

                <div className="flex gap-3 mt-4 px-4">
                  <button
                    onClick={() =>
                      navigate(`/student/Audiolecture/${lecture._id}`)
                    }
                    className="flex-1 cursor-pointer bg-indigo-600 hover:bg-indigo-700 text-white py-2 m-3 rounded-full font-medium shadow-sm transition"
                  >
                    {t("watch")}
                  </button>

                  <DownloadMenu
                    lectureType="audio"
                    lecture={lecture}
                    options={downloadOptions("audio", lecture, audioOpts)}
                    audioOpts={audioOpts}
                    stored={stored.get(lecture._id) || null}
                    busy={!!downloading[lecture._id]}
                    onDownload={(parts) => handleOfflineDownload(lecture, parts)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
