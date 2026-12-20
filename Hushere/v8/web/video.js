import {
  AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, EncodedPacketSink,
  EncodedVideoPacketSource, Input, MP4, Mp4OutputFormat, Output, Quality, canEncodeAudio,
} from "./vendor/mediabunny.mjs";
import { MAX_VIDEO_SECONDS } from "./audio.js";

globalThis[Symbol.for("mediabunny:workerUrl")] = new URL("./vendor/mediabunny.worker.js", import.meta.url);

const OUTPUT_SAMPLE_RATE = 48000;
export const AAC_SILENCE_THRESHOLD = .0005;
export const VIDEO_GUARD_SECONDS = .068;

function openMp4(blob) {
  return new Input({ formats: [MP4], source: new BlobSource(blob) });
}

async function copyVideo(track, destination, decoderConfig) {
  let first = true;
  for await (const packet of new EncodedPacketSink(track).packets()) {
    if (first && packet.type !== "key") throw new Error("The video must start with a key frame.");
    await destination.add(packet, first ? { decoderConfig } : undefined);
    first = false;
  }
  if (first) throw new Error("The MP4 contains no video frames.");
  destination.close();
}

async function muxMp4(track, audio = null) {
  const target = new BufferTarget();
  const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: "in-memory" }) });
  const decoderConfig = await track.getDecoderConfig();
  const videoSource = new EncodedVideoPacketSource("avc");
  output.addVideoTrack(videoSource, { rotation: await track.getRotation() });
  const audioSource = audio && new AudioBufferSource({
    codec: "aac",
    quality: new Quality({ bitrate: audio.numberOfChannels === 1 ? 96000 : 128000 }),
  });
  if (audioSource) output.addAudioTrack(audioSource);
  await output.start();
  try {
    const video = copyVideo(track, videoSource, decoderConfig);
    const sound = audioSource ? audioSource.add(audio).then(() => audioSource.close()) : Promise.resolve();
    await Promise.all([video, sound]);
    await output.finalize();
    return new Blob([target.buffer], { type: "video/mp4" });
  } catch (error) {
    await output.cancel();
    throw error;
  }
}

async function decodeAudioTrack(track, duration) {
  const [sampleRate, numberOfChannels] = await Promise.all([track.getSampleRate(), track.getNumberOfChannels()]);
  if (!(sampleRate >= 8000 && sampleRate <= 96000) || ![1, 2].includes(numberOfChannels)) {
    throw new Error("Choose an MP4 with mono or stereo AAC audio.");
  }
  if (!await track.canDecode()) throw new Error("This browser cannot decode the MP4’s AAC audio.");
  const audio = new AudioBuffer({ length: Math.ceil(duration * sampleRate), numberOfChannels, sampleRate });
  let written = 0;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
    const offset = Math.round(timestamp * sampleRate);
    const first = Math.max(0, -offset);
    const last = Math.min(buffer.length, audio.length - offset);
    if (first >= last) continue;
    if (buffer.numberOfChannels !== numberOfChannels || buffer.sampleRate !== sampleRate) {
      throw new Error("The audio format changes within this MP4.");
    }
    for (let channel = 0; channel < numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel).subarray(first, last);
      audio.copyToChannel(samples, channel, Math.max(0, offset));
    }
    written += last - first;
  }
  if (!written) throw new Error("The MP4 contains no decodable audio samples.");
  if (sampleRate === OUTPUT_SAMPLE_RATE) return audio;
  const resampler = new OfflineAudioContext(numberOfChannels, Math.ceil(duration * OUTPUT_SAMPLE_RATE), OUTPUT_SAMPLE_RATE);
  const source = resampler.createBufferSource();
  source.buffer = audio;
  source.connect(resampler.destination);
  source.start();
  return resampler.startRendering();
}

export async function decodeVideoFile(blob) {
  const input = openMp4(blob);
  try {
    const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    if (!video || !audio || await video.getCodec() !== "avc" || await audio.getCodec() !== "aac") {
      throw new Error("Choose an MP4 with H.264 video and AAC audio.");
    }
    const [videoStart, videoEnd, audioEnd, dimensions, decoderConfig] = await Promise.all([
      video.getFirstTimestampOrNull(),
      video.computeDuration(),
      audio.computeDuration(),
      Promise.all([video.getDisplayWidth(), video.getDisplayHeight()]),
      video.getDecoderConfig(),
    ]);
    const duration = Math.max(videoEnd, audioEnd);
    if (!duration || duration > MAX_VIDEO_SECONDS + .001) throw new Error("Choose an MP4 up to 3 minutes long.");
    if (videoStart === null || Math.abs(videoStart) > .001 || await video.getFlip()) {
      throw new Error("Choose an MP4 whose first video frame starts at zero and uses standard orientation.");
    }
    const preview = document.createElement("video");
    if (!decoderConfig || !preview.canPlayType('video/mp4; codecs="' + decoderConfig.codec + '"')) {
      throw new Error("This browser cannot play the MP4’s H.264 profile.");
    }
    const [buffer, picture] = await Promise.all([decodeAudioTrack(audio, duration), muxMp4(video)]);
    const exportReady = await canEncodeAudio("aac", {
      numberOfChannels: buffer.numberOfChannels,
      sampleRate: buffer.sampleRate,
    });
    return {
      buffer,
      video: { picture, width: dimensions[0], height: dimensions[1], duration: videoEnd, exportReady },
    };
  } finally {
    input.dispose();
  }
}

export async function verifyMp4Audio(blob, spans, source) {
  const input = openMp4(blob);
  try {
    const tracks = await input.getTracks();
    const audio = tracks.find((track) => track.type === "audio");
    const video = tracks.find((track) => track.type === "video");
    if (tracks.length !== 2 || !audio || !video || await audio.getCodec() !== "aac" || await video.getCodec() !== "avc") {
      throw new Error("The MP4 did not contain exactly one replacement audio track and one H.264 video track.");
    }
    const [sampleRate, channels] = await Promise.all([audio.getSampleRate(), audio.getNumberOfChannels()]);
    if (sampleRate !== source.sampleRate || channels !== source.numberOfChannels) {
      throw new Error("The exported audio format could not be verified.");
    }
    if (Math.abs(await audio.computeDuration() - source.duration) > .10) {
      throw new Error("The decoded audio duration differs from the expected length.");
    }
    const checked = new Uint32Array(spans.length);
    let nextSpan = 0;
    for await (const { buffer, timestamp } of new AudioBufferSink(audio).buffers()) {
      const offset = Math.round(timestamp * sampleRate);
      while (spans[nextSpan]?.[1] <= offset) nextSpan++;
      for (let index = nextSpan; index < spans.length && spans[index][0] < offset + buffer.length; index++) {
        const [start, end] = spans[index];
        const from = Math.max(0, start - offset);
        const to = Math.min(buffer.length, end - offset);
        if (from >= to) continue;
        for (let channel = 0; channel < channels; channel++) {
          const samples = buffer.getChannelData(channel);
          for (let frame = from; frame < to; frame++) {
            if (!(Math.abs(samples[frame]) < AAC_SILENCE_THRESHOLD)) {
              throw new Error("Decoded audio exceeded the silence threshold inside a muted range.");
            }
          }
        }
        checked[index] += to - from;
      }
    }
    if (spans.some(([start, end], index) => checked[index] < end - start - 1)) {
      throw new Error("The decoded audio did not cover every muted range.");
    }
  } finally {
    input.dispose();
  }
}

export async function renderProtectedMp4(video, protectedAudio, spans) {
  const input = openMp4(video.picture);
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    const blob = await muxMp4(videoTrack, protectedAudio);
    await verifyMp4Audio(blob, spans, protectedAudio);
    return blob;
  } finally {
    input.dispose();
  }
}
