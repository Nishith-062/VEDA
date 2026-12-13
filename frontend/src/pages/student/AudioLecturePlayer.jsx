import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BACKEND_URL as backendUrl } from "../../config";
import { getAudioLecture, getTranscript, getNotes } from "../../api/lecture.api";
import { pickAudioUrl } from "../../lib/audio";
import { getLectureById, getStoredTranscript, getStoredNotes, getStoredQuiz } from "../../lib/videoDB";
import QuizButton from "../../components/student/QuizButton";
import TranscriptPanel from "../../components/student/TranscriptPanel";
import NotesPanel from "../../components/student/NotesPanel";
import ResumeBanner from "../../components/student/ResumeBanner";
import useLectureProgress from "../../hooks/useLectureProgress";
import ModeSwitch from "../../components/student/ModeSwitch";
import ReadingView from "../../components/student/ReadingView";
import { buildReadingBlocks } from "../../lib/reading";
import { isAccessError } from "../../lib/errors";
import {
  ChevronLeft,
  Loader2,
  Maximize,
  Minimize,
  Volume2,
  Monitor,
} from "lucide-react";

const SectionTitle = ({ children }) => (
  <h2 className="text-xl font-semibold text-gray-800 border-b pb-2 mb-4">
    {children}
  </h2>
);

// ✅ Safely create Blob URLs
const makeBlobUrl = (data, type) => {
  if (!data) return null;
  if (data instanceof Blob) return URL.createObjectURL(data);
  if (data instanceof ArrayBuffer || data instanceof Uint8Array)
    return URL.createObjectURL(new Blob([data], { type }));
  if (typeof data === "string" && data.startsWith("blob:")) return data;
  if (typeof data === "string") return data; // already a valid URL
  return null;
};

export default function AudioLecturePlayer({ lecture: propLecture }) {
  const navigate = useNavigate();
  const { id } = useParams();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const [lecture, setLecture] = useState(propLecture || null);
  const [transcript, setTranscript] = useState(null); // { segments } when available
  const [transcriptStatus, setTranscriptStatus] = useState("none");
  const [notes, setNotes] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  // ?t=<seconds> (from offline search results): jump there once the audio is ready
  const pendingSeekRef = useRef(Number(searchParams.get("t")) || 0);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(true);
  // L2 — "play" (listen with slides) or "read" (slides + notes + what was said, no audio)
  const [mode, setMode] = useState("play");
  const [storedQuiz, setStoredQuiz] = useState(null); // A5: the quiz saved with the download
  const [noAccess, setNoAccess] = useState(false); // the server refused it: not the student's course
  const audioRef = useRef(null);
  const slideContainerRef = useRef(null);

  const slides = lecture?.slides || [];

  useEffect(() => {
    getStoredQuiz("audio", id).then((q) => setStoredQuiz(q || null)).catch(() => {});
  }, [id]);
  // From the server when the lecture came from there (null = no published quiz), else the saved copy
  const quiz = lecture && lecture.quiz !== undefined ? lecture.quiz : storedQuiz;

  // C6 — progress and "continue from…" (waits for the lecture, so the server's position is known)
  const { resumeAt, dismissResume, markTextComplete, handlers: progress } = useLectureProgress({
    lectureType: "audio",
    lectureId: lecture ? id : null,
    courseId: lecture?.course_id,
    title: lecture?.title,
    serverProgress: lecture?.progress,
    skipResume: Number(searchParams.get("t")) > 0,
  });

  // 🔥 Try Offline First → Fallback to Online
  useEffect(() => {
    if (!propLecture && id) {
      const fetchLecture = async () => {
        setLoading(true);
        try {
          // --- 1️⃣ Try Offline (IndexedDB)
          // A copy saved without audio is only used offline; online, the full lecture streams
          const localLecture = await getLectureById(id);
          if (localLecture && (localLecture.audio || !navigator.onLine)) {
            console.log("📦 Loaded offline lecture:", localLecture.title);

            const audioUrl = makeBlobUrl(localLecture.audio, localLecture.audioMime || "audio/webm");
            const slidesWithUrls = (localLecture.slides || []).map((s, i) => ({
              ...s,
              slideNumber: s.slideNumber ?? i + 1, // older downloads didn't store it
              slideUrl: makeBlobUrl(s.blob, "image/png"),
            }));

            setLecture({ ...localLecture, audio: audioUrl, slides: slidesWithUrls });
            if (!audioUrl) setMode("read"); // saved as text only
            const stored = await getStoredTranscript("audio", id).catch(() => null);
            if (stored?.segments?.length) {
              setTranscript(stored);
              setTranscriptStatus("ready");
            }
            const storedNotes = await getStoredNotes("audio", id).catch(() => null);
            if (storedNotes?.summary) setNotes(storedNotes);
            setLoading(false);
            return;
          }

          // --- 2️⃣ Fallback to Online Fetch
          console.log("🌐 Fetching lecture from server...");
          const { data } = await getAudioLecture(id);
          const fetchedLecture = data?.data;

          if (fetchedLecture) {
            setLecture({
              ...fetchedLecture,
              audio: pickAudioUrl(fetchedLecture).startsWith("http")
                ? pickAudioUrl(fetchedLecture)
                : `${backendUrl}${pickAudioUrl(fetchedLecture)}`,
              slides: (fetchedLecture.slides || []).map((s) => ({
                ...s,
                slideUrl: s.slideUrl?.startsWith("http")
                  ? s.slideUrl
                  : `${backendUrl}${s.slideUrl}`,
              })),
            });

            const status = fetchedLecture.transcript?.status || "none";
            setTranscriptStatus(status);
            if (status === "ready") {
              getTranscript("audio", id, fetchedLecture.transcript.version)
                .then((res) => setTranscript(res.data))
                .catch((e) => console.error("Transcript not loaded:", e));
            }
            if (fetchedLecture.notes?.status === "ready") {
              getNotes("audio", id, fetchedLecture.notes.version)
                .then((res) => setNotes(res.data))
                .catch(() => {}); // hidden by the teacher, or not available
            }
          }
        } catch (err) {
          console.error("❌ Error fetching lecture:", err);
          setNoAccess(isAccessError(err));
        } finally {
          setLoading(false);
        }
      };
      fetchLecture();
    }
  }, [id, propLecture]);

  // --- Fullscreen Handler ---
  const toggleFullscreen = useCallback(() => {
    if (!slideContainerRef.current) return;

    if (!document.fullscreenElement) {
      slideContainerRef.current.requestFullscreen().catch((err) =>
        console.error("Fullscreen error:", err)
      );
    } else {
      document.exitFullscreen();
    }
  }, []);

  // Sync fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const seekTo = (seconds) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = seconds;
    audioRef.current.play().catch(() => {}); // browsers may block autoplay; position is still set
  };

  const handleLoadedMetadata = () => {
    if (pendingSeekRef.current > 0 && audioRef.current) {
      audioRef.current.currentTime = pendingSeekRef.current;
      pendingSeekRef.current = 0;
    }
  };

  // --- Audio time to slide sync ---
  const handleTimeUpdate = (event) => {
    if (!audioRef.current) return;
    progress.onTimeUpdate(event);
    const currentTime = audioRef.current.currentTime;
    setCurrentTime(currentTime);
    if (slides.length === 0) return;

    let newIndex = currentSlideIndex;
    for (let i = 0; i < slides.length; i++) {
      if (currentTime >= slides[i].startTime) newIndex = i;
      else break;
    }

    if (newIndex !== currentSlideIndex) setCurrentSlideIndex(newIndex);
  };

  // Reset when lecture changes
  useEffect(() => {
    setCurrentSlideIndex(0);
    if (audioRef.current) audioRef.current.currentTime = 0;
  }, [lecture]);

  const readingBlocks = useMemo(
    () => buildReadingBlocks({ lectureType: "audio", slides, segments: transcript?.segments || [], notes }),
    [slides, transcript, notes]
  );
  const canRead = !!(transcript?.segments?.length || notes?.summary);
  const listenFrom = (seconds) => {
    pendingSeekRef.current = seconds; // the audio element seeks once it has loaded
    setMode("play");
  };

  // --- Loading state ---
  if (loading)
    return (
      <div className="flex justify-center items-center h-screen bg-gray-50">
        <Loader2 className="w-8 h-8 mr-2 animate-spin text-blue-600" />
        <p className="text-lg text-gray-700">Loading Lecture...</p>
      </div>
    );

  if (!lecture)
    return (
      <div className="flex flex-col gap-4 justify-center items-center h-screen bg-gray-100 text-gray-600 px-6 text-center">
        <p>{t(noAccess ? "lectureNoAccess" : "lectureNotAvailable")}</p>
        <button onClick={() => navigate(-1)} className="px-4 py-2 rounded-lg bg-blue-600 text-white">
          {t("goBack")}
        </button>
      </div>
    );

  // --- Main UI ---
  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6 lg:p-8">
      {/* Header */}
      {!isFullscreen && (
        <div className="flex items-center justify-between mb-6">
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors shadow-md"
          >
            <ChevronLeft className="w-5 h-5 mr-1" />
            Go Back
          </button>
          <h1 className="text-2xl font-bold text-gray-900 truncate max-w-[60%] sm:max-w-[70%]">
            {lecture.title || "Lecture Player"}
          </h1>
        </div>
      )}

      {!isFullscreen && (canRead || !lecture.audio) && (
        <div className="flex justify-center mb-6">
          <ModeSwitch mode={mode} onChange={setMode} canPlay={!!lecture.audio} canRead={canRead} />
        </div>
      )}
      {!lecture.audio && <p className="text-center text-sm text-gray-500 mb-4">{t("noAudioDownloaded")}</p>}
      {!isFullscreen && quiz && (
        <div className="flex justify-center mb-6">
          <QuizButton lectureType="audio" lectureId={id} title={lecture.title} quiz={quiz} />
        </div>
      )}

      {mode === "read" ? (
        <ReadingView
          blocks={readingBlocks}
          notes={notes}
          onListenFrom={lecture.audio ? listenFrom : null}
          listenLabel={t("listenFromHere")}
          onReachedEnd={markTextComplete}
          focusTime={Number(searchParams.get("t")) || null}
        />
      ) : (
      <div
        className={`max-w-7xl mx-auto ${
          isFullscreen
            ? "w-screen h-screen max-w-none"
            : "grid lg:grid-cols-3 gap-8"
        }`}
      >
        {/* Slides Section */}
        <div
          ref={slideContainerRef}
          className={`relative ${
            isFullscreen
              ? "lg:col-span-3 w-full h-full bg-black flex justify-center items-center"
              : "lg:col-span-2 bg-white rounded-xl shadow-2xl overflow-hidden border border-gray-200"
          }`}
        >
          {!isFullscreen && (
            <div className="p-6">
              <SectionTitle>
                <Monitor className="inline w-5 h-5 mr-2 text-blue-600" />
                Current Slide
              </SectionTitle>
            </div>
          )}

          {slides.length > 0 ? (
            <div
              className={`flex justify-center items-center ${
                isFullscreen
                  ? "w-full h-full p-2"
                  : "bg-gray-100 rounded-lg p-2 aspect-video"
              }`}
            >
              <img
                src={slides[currentSlideIndex]?.slideUrl}
                alt={`Slide ${currentSlideIndex + 1}`}
                className={`w-full h-auto object-contain ${
                  isFullscreen
                    ? "max-w-full max-h-full rounded-none"
                    : "max-h-[80vh] rounded-md shadow-lg"
                }`}
              />
            </div>
          ) : (
            !isFullscreen && (
              <div className="text-center py-10 bg-gray-100 rounded-lg">
                <p className="text-lg text-gray-500">
                  No slides available for this lecture.
                </p>
              </div>
            )
          )}

          {/* Fullscreen toggle */}
          <button
            onClick={toggleFullscreen}
            className={`absolute top-4 right-4 p-2 rounded-full transition-colors z-10 ${
              isFullscreen
                ? "text-white bg-black/50 hover:bg-black/75"
                : "text-gray-900 bg-white shadow-lg hover:bg-gray-100"
            }`}
            title={isFullscreen ? "Exit Fullscreen (Esc)" : "View Fullscreen"}
          >
            {isFullscreen ? (
              <Minimize className="w-6 h-6" />
            ) : (
              <Maximize className="w-6 h-6" />
            )}
          </button>
        </div>

        {/* Audio Section */}
        {!isFullscreen && (
          <div className="space-y-6 lg:col-span-1">
            <div className="bg-white rounded-xl shadow-xl p-6 border border-gray-200">
              <SectionTitle>
                <Volume2 className="inline w-5 h-5 mr-2 text-blue-600" />
                Audio Player
              </SectionTitle>

              {resumeAt != null && (
                <ResumeBanner
                  seconds={resumeAt}
                  onResume={() => {
                    seekTo(resumeAt);
                    dismissResume();
                  }}
                  onDismiss={dismissResume}
                />
              )}

              {lecture.audio ? (
                <audio
                  ref={audioRef}
                  controls
                  src={lecture.audio}
                  className="w-full mt-4 rounded-lg"
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onSeeking={progress.onSeeking}
                  onPause={progress.onPause}
                  onEnded={progress.onEnded}
                />
              ) : (
                <p className="text-gray-500 text-center py-4">
                  No audio source available.
                </p>
              )}

              <div className="mt-4 pt-4 border-t text-sm text-gray-600">
                <p className="font-medium">Current Slide:</p>
                <p className="text-blue-600 font-semibold">
                  {currentSlideIndex + 1} of {slides.length}
                </p>
                <p className="mt-2 font-medium">Slide Title:</p>
                <p className="italic">
                  {slides[currentSlideIndex]?.title || "N/A"}
                </p>
              </div>
            </div>

            {notes?.summary && <NotesPanel notes={notes} slideNumber={slides[currentSlideIndex]?.slideNumber} />}

            {transcript?.segments?.length > 0 ? (
              <TranscriptPanel segments={transcript.segments} currentTime={currentTime} onSeek={seekTo} />
            ) : (
              transcriptStatus === "processing" && (
                <p className="text-sm text-gray-500 px-2">{t("transcriptProcessing")}</p>
              )
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
