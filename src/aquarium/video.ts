import { bubbleTrack, SAMPLE_RATE } from "./BubbleAudio";
import { AudioBufferSource, canEncodeAudio, CanvasSource, Mp4OutputFormat, Output, StreamTarget, canEncodeVideo } from "mediabunny";

export const VIDEO = { width: 1920, height: 1080, frameRate: 30, bitrate: 8_000_000 };

declare global {
  interface Window {
    showSaveFilePicker?: (options: {
      suggestedName: string;
      types: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<FileSystemFileHandle>;
  }
}

export async function chooseVideoFile() {
  if (!window.showSaveFilePicker || !window.VideoEncoder) {
    throw new Error("Open Stillwater in desktop Chrome or Edge to export MP4.");
  }
  // The picker needs the original click's user activation.
  const file = await window.showSaveFilePicker({
    suggestedName: "Stillwater-1080p.mp4",
    types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }],
  });
  if (!await canEncodeVideo("avc", VIDEO)) throw new Error("This device cannot encode 1080p H.264 video.");
  return file;
}

async function createAudioSource() {
  const config = { numberOfChannels: 2, sampleRate: SAMPLE_RATE, bitrate: 128_000 };
  for (const codec of ["aac", "opus"] as const) {
    if (await canEncodeAudio(codec, config)) return new AudioBufferSource({ codec, bitrate: config.bitrate });
  }
  throw new Error("Audio encoding unavailable. Disable Include bubble sounds for silent video.");
}

export async function encodeVideo(
  file: FileSystemFileHandle, canvas: HTMLCanvasElement, seconds: number,
  render: (time: number) => void, signal: AbortSignal, progress: (fraction: number) => void,
  volume: number | null,
) {
  const fps = VIDEO.frameRate;
  const frames = Math.round(seconds * fps);
  const audio = volume === null ? null : await createAudioSource();
  const blocks = bubbleTrack(seconds, volume ?? 0);
  let audioEnd = 0;
  const disk = await file.createWritable();
  // The muxer closes its stream even on cancellation. Commit the actual file only on success.
  const target = new StreamTarget(new WritableStream({ write: chunk => disk.write(chunk) }),
    { chunked: true, chunkSize: 4 * 1024 * 1024 });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target });
  try {
    const source = new CanvasSource(canvas, { codec: "avc", bitrate: VIDEO.bitrate, keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: fps });
    if (audio) output.addAudioTrack(audio);
    await output.start();
    let lastUpdate = performance.now();
    for (let frame = 0; frame < frames; frame++) {
      signal.throwIfAborted();
      const time = frame / fps;
      if (audio && time >= audioEnd) {
        const block = await blocks.next();
        if (block.done) throw new Error("Bubble track ended early.");
        await audio.add(block.value);
        audioEnd += block.value.duration;
      }
      render(time);
      // Capture synchronously after drawing, before WebGL discards its back buffer.
      await source.add(time, 1 / fps);
      if (performance.now() - lastUpdate >= 200) {
        progress(frame / frames);
        await new Promise(resolve => setTimeout(resolve, 0));
        lastUpdate = performance.now();
      }
    }
    signal.throwIfAborted();
    progress(1);
    await output.finalize();
    signal.throwIfAborted();
    await disk.close();
  } catch (error) {
    await output.cancel().catch(() => {});
    await disk.abort().catch(() => {});
    throw error;
  }
}
