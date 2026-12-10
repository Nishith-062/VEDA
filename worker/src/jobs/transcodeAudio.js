import path from "node:path";

// L1 backfill: an older lecture's audio → speech-optimised Opus, uploaded back to the backend.
export default async function transcodeAudio({ inputs, workDir, tools, signal }) {
  const media = path.join(workDir, "original");
  const opus = path.join(workDir, "speech.webm");

  await tools.download(inputs.mediaUrl, media, { signal });
  await tools.toSpeechOpus(media, opus, { signal });
  return { result: {}, filePath: opus };
}
