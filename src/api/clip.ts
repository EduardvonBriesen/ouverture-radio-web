// A clip of a station's stream, for Shazam (browser.ts: a song noted is
// identified through the relay, netlify/functions/identify.mts): read for a
// while (a separate download, the <audio> plays on), decoded here, as 16 kHz
// mono s16le PCM, as Shazam takes it.

const CLIP_MS = 10000; // the stream read this long
const CLIP_S = 12; // seconds sent, at most
const CLIP_BYTES = 4 << 20; // the stream read this far, at most
const RATE = 16000;

/** A clip of the stream at `url`. Throws when the stream lets no page read it
 * (no CORS) or does not decode. */
export async function recordClip(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CLIP_MS);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    const reader = (await fetch(url, {signal: abort.signal, cache: "no-store"})).body!.getReader();
    while (size < CLIP_BYTES) {
      const {done, value} = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
  } catch (error) {
    if (!abort.signal.aborted || !size) throw error; // aborted: long enough
  } finally {
    clearTimeout(timer);
    abort.abort(); // a live stream: stop reading it
  }
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await new Blob(chunks).arrayBuffer());
  // resampled and mixed down to one channel, by rendering it
  const length = Math.floor(Math.min(decoded.duration, CLIP_S) * RATE);
  const context = new OfflineAudioContext(1, length, RATE);
  const source = context.createBufferSource();
  source.buffer = decoded;
  source.connect(context.destination);
  source.start();
  const samples = (await context.startRendering()).getChannelData(0);
  const pcm = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((x, i) => pcm.setInt16(i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  return new Uint8Array(pcm.buffer);
}
