import path from "node:path";

// A1: lecture media → timestamped transcript (whisper.cpp).
export default async function transcribe({ inputs, workDir, config, tools, signal }) {
  const media = path.join(workDir, "media");
  const wav = path.join(workDir, "audio.wav");

  await tools.download(inputs.mediaUrl, media, { signal });
  await tools.toWhisperWav(media, wav, { signal });
  const result = await tools.transcribeWav(wav, {
    bin: config.whisperBin,
    model: config.whisperModel,
    threads: config.whisperThreads,
    language: inputs.language || "auto",
    signal,
  });
  return { result };
}
