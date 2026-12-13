import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Loader2, Video as VideoIcon } from "lucide-react";
import { getVideoLecture, getTranscript, getNotes } from "../../api/lecture.api";
import { getVideoById, getStoredTranscript, getStoredNotes, getStoredQuiz, toBlob } from "../../lib/videoDB";
import QuizButton from "../../components/student/QuizButton";
import { toVtt } from "../../lib/vtt";
import useLectureProgress from "../../hooks/useLectureProgress";
import TranscriptPanel from "../../components/student/TranscriptPanel";
import NotesPanel from "../../components/student/NotesPanel";
import ResumeBanner from "../../components/student/ResumeBanner";
import ModeSwitch from "../../components/student/ModeSwitch";
import ReadingView from "../../components/student/ReadingView";
import { buildReadingBlocks } from "../../lib/reading";
import { isAccessError } from "../../lib/errors";

// V1 — video lectures play inside VEDA (docs/design-learning-loop.md), so progress, notes,
// the transcript and captions work for videos too. A downloaded copy is used when there is
// one (no data used), otherwise the video streams. Saved as text only (L2), it opens to read.
export default function VideoLecturePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const startAt = Number(searchParams.get("t")) || 0;

  const videoRef = useRef(null);
  const pendingSeekRef = useRef(startAt);
  const [lecture, setLecture] = useState(null);
  const [src, setSrc] = useState(null);
  const [transcript, setTranscript] = useState(null);
  const [notes, setNotes] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState("play"); // L2: "play" (watch) or "read"
  const [storedQuiz, setStoredQuiz] = useState(null); // A5: the quiz saved with the download
  const [noAccess, setNoAccess] = useState(false); // the server refused it: not the student's course

  useEffect(() => {
    getStoredQuiz("video", id).then((q) => setStoredQuiz(q || null)).catch(() => {});
  }, [id]);
  // From the server when online (null = no published quiz), else the saved copy
  const quiz = lecture && lecture.quiz !== undefined ? lecture.quiz : storedQuiz;

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;

    (async () => {
      setLoading(true);
      const local = await getVideoById(id).catch(() => null);
      let online = null;
      let refused = false;
      if (navigator.onLine) {
        online = await getVideoLecture(id)
          .then((res) => res.data.data)
          .catch((err) => {
            refused = isAccessError(err);
            return null;
          });
      }
      if (cancelled) return;
      setNoAccess(refused && !local);

      const blob = toBlob(local?.blob);
      if (blob) {
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      } else if (online?.url) {
        setSrc(online.url);
      }
      setLecture(online || (local ? { _id: id, title: local.title, course_id: local.course_id } : null));
      if (!blob && !online?.url) setMode("read"); // saved as text only, and offline

      // Transcript and notes: from the server when ready, else the copies saved with the download
      const fromServer = online?.transcript?.status === "ready";
      const segments = fromServer
        ? await getTranscript("video", id, online.transcript.version).then((r) => r.data).catch(() => null)
        : await getStoredTranscript("video", id).catch(() => null);
      if (!cancelled && segments?.segments?.length) setTranscript(segments);

      const notesData =
        online?.notes?.status === "ready"
          ? await getNotes("video", id, online.notes.version).then((r) => r.data).catch(() => null)
          : await getStoredNotes("video", id).catch(() => null);
      if (!cancelled && notesData?.summary && !notesData.hidden) setNotes(notesData);
      if (!cancelled) setLoading(false);
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  // Captions built on the device from the transcript: no extra download, works offline
  const captionsUrl = useMemo(
    () => (transcript?.segments?.length ? URL.createObjectURL(new Blob([toVtt(transcript.segments)], { type: "text/vtt" })) : null),
    [transcript]
  );
  useEffect(() => () => captionsUrl && URL.revokeObjectURL(captionsUrl), [captionsUrl]);

  const { resumeAt, dismissResume, markTextComplete, handlers } = useLectureProgress({
    lectureType: "video",
    lectureId: lecture ? id : null,
    courseId: lecture?.course_id,
    title: lecture?.title,
    serverProgress: lecture?.progress,
    skipResume: startAt > 0,
  });

  const seekTo = (seconds) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seconds;
    video.play().catch(() => {}); // autoplay may be blocked; the position is still set
  };

  const handleLoadedMetadata = () => {
    if (pendingSeekRef.current > 0 && videoRef.current) {
      videoRef.current.currentTime = pendingSeekRef.current;
      pendingSeekRef.current = 0;
    }
  };

  const readingBlocks = useMemo(
    () => buildReadingBlocks({ lectureType: "video", segments: transcript?.segments || [], notes }),
    [transcript, notes]
  );
  const canRead = readingBlocks.length > 0 || !!notes?.summary;
  const watchFrom = (seconds) => {
    pendingSeekRef.current = seconds; // the video seeks once it has loaded
    setMode("play");
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-screen bg-gray-50">
        <Loader2 className="w-8 h-8 mr-2 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!lecture || (!src && !canRead)) {
    return (
      <div className="flex flex-col gap-4 justify-center items-center h-screen bg-gray-100 text-gray-600 px-6 text-center">
        <p>{t(noAccess ? "lectureNoAccess" : "videoNotAvailable")}</p>
        <button onClick={() => navigate(-1)} className="px-4 py-2 rounded-lg bg-blue-600 text-white">
          {t("goBack")}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6 lg:p-8">
      <div className="flex items-center justify-between gap-4 mb-6">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-md"
        >
          <ChevronLeft className="w-5 h-5 mr-1" />
          {t("goBack")}
        </button>
        <h1 className="text-2xl font-bold text-gray-900 truncate">{lecture.title}</h1>
      </div>

      {canRead && (
        <div className="flex justify-center mb-6">
          <ModeSwitch mode={mode} onChange={setMode} canPlay={!!src} canRead={canRead} playKey="watch" />
        </div>
      )}
      {!src && <p className="text-center text-sm text-gray-500 mb-4">{t("noVideoDownloaded")}</p>}
      {quiz && (
        <div className="flex justify-center mb-6">
          <QuizButton lectureType="video" lectureId={id} title={lecture.title} quiz={quiz} />
        </div>
      )}

      {mode === "read" ? (
        <ReadingView
          blocks={readingBlocks}
          notes={notes}
          onListenFrom={src ? watchFrom : null}
          listenLabel={t("watchFromHere")}
          onReachedEnd={markTextComplete}
          focusTime={startAt || null}
        />
      ) : (
      <div className="max-w-7xl mx-auto grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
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
          <div className="bg-black rounded-xl overflow-hidden shadow-2xl">
            <video
              ref={videoRef}
              data-testid="lecture-video"
              controls
              playsInline
              preload="metadata"
              src={src}
              className="w-full max-h-[75vh]"
              onLoadedMetadata={handleLoadedMetadata}
              onTimeUpdate={(e) => {
                setCurrentTime(e.currentTarget.currentTime);
                handlers.onTimeUpdate(e);
              }}
              onSeeking={handlers.onSeeking}
              onPause={handlers.onPause}
              onEnded={handlers.onEnded}
            >
              {captionsUrl && (
                <track kind="captions" src={captionsUrl} srcLang={transcript.language || "en"} label={t("captions")} default />
              )}
            </video>
          </div>
          {lecture.course_name && (
            <p className="mt-3 text-sm text-gray-500 flex items-center gap-2">
              <VideoIcon className="w-4 h-4" /> {lecture.course_name}
            </p>
          )}
        </div>

        <div className="space-y-6 lg:col-span-1">
          {notes && <NotesPanel notes={notes} currentTime={currentTime} />}
          {transcript?.segments?.length > 0 ? (
            <TranscriptPanel segments={transcript.segments} currentTime={currentTime} onSeek={seekTo} />
          ) : (
            lecture.transcript?.status === "processing" && <p className="text-sm text-gray-500 px-2">{t("transcriptProcessing")}</p>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
