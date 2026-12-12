import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "../store/useAuthStore";
import { getProgress, saveProgress } from "../lib/videoDB";
import { noteDirty, syncNow } from "../lib/sync";
import {
  addBuckets,
  createTracker,
  isHeardComplete,
  newRecord,
  resetTracker,
  resumePosition,
  trackTime,
} from "../lib/progress";

const SAVE_EVERY = 10 * 1000;

// C6 — records what a student hears in an <audio>/<video> element (docs/design-learning-loop.md).
// Wire the returned handlers to the media element's events. Only students are tracked.
//
//   lecture: { lectureType, lectureId, courseId?, title?, serverProgress? ({ p, pos, done }) }
//   skipResume: true when the page was opened at a specific time (e.g. a search result)
export default function useLectureProgress({ lectureType, lectureId, courseId, title, serverProgress, skipResume }) {
  const user = useAuthStore((s) => s.authUser);
  const isStudent = user?.role === "Student";
  const recordRef = useRef(null);
  const trackerRef = useRef(createTracker());
  const lastSaveRef = useRef(0);
  const [resumeAt, setResumeAt] = useState(null);

  // Load this device's record (or start one) whenever the lecture changes
  useEffect(() => {
    recordRef.current = null;
    trackerRef.current = createTracker();
    setResumeAt(null);
    if (!isStudent || !lectureId) return;

    let cancelled = false;
    getProgress(lectureType, lectureId)
      .catch(() => null)
      .then((stored) => {
        if (cancelled) return;
        const record = stored || newRecord({ userId: user._id, lectureType, lectureId });
        recordRef.current = { ...record, userId: user._id, courseId: courseId || record.courseId, title: title || record.title };
        if (!skipResume) setResumeAt(resumePosition(serverProgress, stored));
      });
    return () => {
      cancelled = true;
    };
    // serverProgress/title/courseId only matter for the first load of a lecture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lectureType, lectureId, isStudent, user?._id]);

  const save = useCallback(async (now = false) => {
    const record = recordRef.current;
    if (!record?.dirty) return;
    if (!now && Date.now() - lastSaveRef.current < SAVE_EVERY) return;
    lastSaveRef.current = Date.now();
    try {
      noteDirty(await saveProgress(record));
    } catch (err) {
      console.warn("Progress not saved:", err);
    }
  }, []);

  const onTimeUpdate = useCallback(
    (event) => {
      const record = recordRef.current;
      if (!record) return;
      const media = event.currentTarget;
      if (Number.isFinite(media.duration) && media.duration > 0) record.duration = Math.max(record.duration, media.duration);

      const buckets = trackTime(trackerRef.current, media.currentTime, record.duration);
      if (buckets.length) record.heard = addBuckets(record.heard, buckets);
      record.lastPosition = media.currentTime;
      record.positionAt = Date.now();
      if (!record.completedAt && isHeardComplete(record)) {
        record.completedAt = Date.now();
        record.completedVia = "listen";
      }
      record.dirty = true;
      record.updatedAt = Date.now();
      save();
    },
    [save]
  );

  const onSeeking = useCallback(() => resetTracker(trackerRef.current), []);

  const onPause = useCallback(() => {
    resetTracker(trackerRef.current);
    save(true).then(() => syncNow());
  }, [save]);

  const onEnded = useCallback(() => {
    const record = recordRef.current;
    if (record) {
      // Next time, start from the beginning rather than offering to resume at the very end
      record.lastPosition = 0;
      record.positionAt = Date.now();
      record.dirty = true;
      record.updatedAt = Date.now();
    }
    onPause();
  }, [onPause]);

  // L2 — the student read to the end of the text view
  const markTextComplete = useCallback(() => {
    const record = recordRef.current;
    if (!record || record.completedAt) return;
    record.completedAt = Date.now();
    record.completedVia = "text";
    record.dirty = true;
    record.updatedAt = Date.now();
    save(true).then(() => syncNow());
  }, [save]);

  // Save when leaving the page
  useEffect(() => () => void save(true), [save, lectureId]);

  return {
    resumeAt,
    dismissResume: () => setResumeAt(null),
    markTextComplete,
    handlers: { onTimeUpdate, onSeeking, onPause, onEnded },
  };
}
