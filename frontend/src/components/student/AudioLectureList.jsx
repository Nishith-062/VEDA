import { Download, VideoIcon, CheckCircle } from "lucide-react";
import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { BACKEND_URL as backendUrl } from "../../config";
import ProgressBar from "./ProgressBar";

export const AudioLectureList = ({
  AudioLectures = [],
  handleOfflineDownload,
  AudioLectureloading = false,
  selectedAudioLecture = null,
  offlineLectures = [],
  downloading = {},
  progressFor = () => ({}),
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const downloadedAudioIds = new Set((offlineLectures || []).map((l) => l.id));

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
            const isDownloaded = downloadedAudioIds.has(lecture._id);
            const isDownloading = downloading[lecture._id] || false;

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

                <div className="flex gap-3 mt-4 px-4">
                  <button
                    onClick={() =>
                      navigate(`/student/Audiolecture/${lecture._id}`)
                    }
                    className="flex-1 cursor-pointer bg-indigo-600 hover:bg-indigo-700 text-white py-2 m-3 rounded-full font-medium shadow-sm transition"
                  >
                    {t("watch")}
                  </button>

                  {isDownloaded ? (
                    <span className="flex items-center gap-2 flex-1 justify-center bg-green-50 border border-green-200 text-green-600 py-2 m-3 rounded-full font-medium shadow-sm">
                      <CheckCircle className="w-4 h-4" /> {t("saved")}
                    </span>
                  ) : (
                    <button
                      onClick={() => handleOfflineDownload(lecture)}
                      disabled={isDownloading}
                      className="flex-1 bg-gray-100 cursor-pointer hover:bg-gray-200 text-gray-700 py-2 m-3 rounded-full font-medium shadow-sm transition flex items-center justify-center gap-2"
                    >
                      {isDownloading ? (
                        t("downloading")
                      ) : (
                        <>
                          <Download className="w-4 h-4" /> {t("download")}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
