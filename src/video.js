/* A frame-based exporter. MOV is implemented here for browsers without
   WebCodecs. WebM and green-screen MP4 use native video encoders. */
const VideoOutput = (() => {
  'use strict';
  const fps = 30;
  const bytes = (...values) => new Uint8Array(values);
  const u16 = (n) => bytes(n >>> 8, n);
  const u32 = (n) => bytes(n >>> 24, n >>> 16, n >>> 8, n);
  const ascii = (s) => new TextEncoder().encode(s);
  const zero = (n) => new Uint8Array(n);
  function join(...parts) {
    const out = zero(parts.reduce((sum, p) => sum + p.byteLength, 0));
    let pos = 0;
    for (const p of parts) {
      out.set(p, pos);
      pos += p.byteLength;
    }
    return out;
  }

  // QuickTime Animation, 32-bit ARGB. For delta frames omit unchanged
  // rows and runs. All channel values come from straight-alpha ImageData.
  // Write a valid single unchanged scanline on holds. Some players discard
  // the 7-byte shortcut entirely, including the hold after the last answer.
  const holdFrame = join(u32(17), u16(8), u32(0), u16(1), u16(0), bytes(1, 255, 0));
  function animationFrame(out, rgba, pixels, prev, { x, y, width: w }) {
    const view = new DataView(out.buffer);
    let first = 0,
      last = pixels.length;
    if (prev) {
      while (first < last && pixels[first] === prev[first]) first++;
      if (first === last) return holdFrame;
      while (last > first && pixels[last - 1] === prev[last - 1]) last--;
      first = Math.floor(first / w) * w;
      last = Math.ceil(last / w) * w;
      view.setUint16(6, y + first / w);
      view.setUint16(8, 0);
      view.setUint16(10, (last - first) / w);
      view.setUint16(12, 0);
    }
    view.setUint16(4, prev ? 8 : 0);
    let p = prev ? 14 : 6;
    function writeColor(i) {
      const j = i * 4;
      out[p++] = rgba[j + 3];
      out[p++] = rgba[j];
      out[p++] = rgba[j + 1];
      out[p++] = rgba[j + 2];
    }
    function skip(n) {
      while (n > 254) {
        out[p++] = 255;
        out[p++] = 0;
        n -= 254;
      }
      out[p++] = n + 1;
    }
    for (let start = first; start < last; start += w) {
      let i = start,
        end = start + w;
      if (prev) {
        while (end > start && pixels[end - 1] === prev[end - 1]) end--;
        while (i < end && pixels[i] === prev[i]) i++;
      }
      // Each changed scanline starts at a full-frame column. Unchanged
      // scanlines still use the single empty run.
      skip(i === end ? 0 : x + i - start);
      while (i < end) {
        if (prev && pixels[i] === prev[i]) {
          let same = i + 1;
          while (same < end && pixels[same] === prev[same]) same++;
          out[p++] = 0;
          skip(same - i);
          i = same;
        } else if (i + 1 < end && pixels[i] === pixels[i + 1]) {
          let run = 2;
          while (i + run < end && run < 127 && pixels[i] === pixels[i + run]) run++;
          out[p++] = 256 - run;
          writeColor(i);
          i += run;
        } else {
          const mark = p++;
          const base = i;
          do {
            writeColor(i++);
          } while (
            i < end &&
            i - base < 127 &&
            !(prev && pixels[i] === prev[i]) &&
            !(i + 1 < end && pixels[i] === pixels[i + 1])
          );
          out[mark] = i - base;
        }
      }
      out[p++] = 255;
    }
    out[p++] = 0;
    view.setUint32(0, p);
    return out.subarray(0, p);
  }

  // After encoding a keyframe, pack the moving rectangle in place. Each row
  // is copied toward the start so unread pixels are never overwritten.
  function cropPixels(pixels, stride, { x, y, width, height }) {
    if (stride === width) return pixels.subarray(y * stride, (y + height) * stride);
    for (let row = 0; row < height; row++) {
      const start = (y + row) * stride + x;
      pixels.copyWithin(row * width, start, start + width);
    }
    return pixels.subarray(0, width * height);
  }

  // A single video track with constant frame duration, no audio or edits.
  function atom(name, ...parts) {
    const len = parts.reduce((n, p) => n + p.byteLength, 8);
    return join(u32(len), ascii(name), ...parts);
  }
  const full = (name, ...parts) => atom(name, zero(4), ...parts);
  function movie(w, h) {
    const parts = [], sizes = [], keys = [], offsets = [];
    // Copy each sample out of the reusable encoder buffer immediately. Seal
    // small batches so the browser can manage their storage during rendering.
    const batch = zero(2 * 1024 * 1024);
    let used = 0;
    function flush() {
      if (used) parts.push(new Blob([batch.subarray(0, used)]));
      used = 0;
    }
    function add(data, key, index = sizes.length) {
      if (key) keys.push(sizes.length + 1);
      offsets.push(index - sizes.length);
      sizes.push(data.length);
      if (used + data.length > batch.length) flush();
      if (data.length > batch.length) parts.push(new Blob([data]));
      else {
        batch.set(data, used);
        used += data.length;
      }
    }
    function finish(avcConfig) {
      flush();
      return movieFile(w, h, parts, sizes, keys, offsets, avcConfig);
    }
    return { add, finish };
  }
  function movieFile(w, h, parts, sizes, keys, offsets, avcConfig) {
    const avc = !!avcConfig;
    const count = sizes.length;
    const ftyp = avc
      ? atom('ftyp', ascii('isom'), u32(512), ascii('isomiso2avc1mp41'))
      : atom('ftyp', ascii('qt  '), u32(512), ascii('qt  '));
    const matrix = join(u32(65536), zero(12), u32(65536), zero(12), u32(1 << 30));
    const name = ascii(avc ? 'H.264' : 'Animation');
    const entry = atom(
      avc ? 'avc1' : 'rle ',
      zero(6),
      u16(1),
      zero(16),
      u16(w),
      u16(h),
      u32(72 << 16),
      u32(72 << 16),
      u32(0),
      u16(1),
      bytes(name.length),
      name,
      zero(31 - name.length),
      u16(avc ? 24 : 32),
      u16(65535),
      avc ? atom('avcC', avcConfig) : zero(0),
    );
    const tables = [
      full('stsd', u32(1), entry),
      full('stts', u32(1), u32(count), u32(1)),
      full('stss', u32(keys.length), ...keys.map(u32)),
      full('stsc', u32(1), u32(1), u32(count), u32(1)),
      full('stsz', u32(0), u32(count), ...sizes.map(u32)),
    ];
    // Keep AVC samples in decode order. Signed offsets recover presentation
    // time when an encoder emits a later frame first.
    if (offsets.some((n) => n !== 0)) {
      tables.push(atom('ctts', u32(1 << 24), u32(count), ...offsets.map((n) => join(u32(1), u32(n)))));
    }
    function metadata(offset) {
      const stbl = atom('stbl', ...tables, full('stco', u32(1), u32(offset)));
      const minf = atom(
        'minf',
        atom('vmhd', u32(1), zero(8)),
        atom('dinf', full('dref', u32(1), atom('url ', u32(1)))),
        stbl,
      );
      const mdia = atom(
        'mdia',
        full('mdhd', zero(8), u32(fps), u32(count), u16(0x55c4), u16(0)),
        full('hdlr', zero(4), ascii('vide'), zero(12), bytes(0)),
        minf,
      );
      const trak = atom(
        'trak',
        atom(
          'tkhd',
          u32(7),
          zero(8),
          u32(1),
          u32(0),
          u32(count),
          zero(16),
          matrix,
          u32(w << 16),
          u32(h << 16),
        ),
        mdia,
      );
      return atom(
        'moov',
        full(
          'mvhd',
          zero(8),
          u32(fps),
          u32(count),
          u32(65536),
          u16(256),
          zero(10),
          matrix,
          zero(24),
          u32(2),
        ),
        trak,
      );
    }
    const moov = metadata(ftyp.length + metadata(0).length + 8);
    const len = sizes.reduce((n, size) => n + size, 8);
    return new Blob([ftyp, moov, u32(len), ascii('mdat'), ...parts], {
      type: avc ? 'video/mp4' : 'video/quicktime',
    });
  }

  // WebM pairs each VP9 image with its own VP9 alpha plane (BlockAddID 1).
  function integer(n) {
    if (n < 256) return bytes(n);
    if (n < 65536) return u16(n);
    if (n < 16777216) return bytes(n >>> 16, n >>> 8, n);
    return u32(n);
  }
  function element(id, ...data) {
    const size = data.reduce((total, p) => total + p.length, 0);
    const length =
      size < 127 ? bytes(128 + size) : size < 16383 ? u16(16384 + size) : u32(0x10000000 + size);
    return join(integer(id), length, ...data);
  }
  const num = (id, n) => element(id, integer(n));
  const str = (id, s) => element(id, ascii(s));
  function webm(w, h, count) {
    const header = element(
      0x1a45dfa3,
      num(0x4286, 1),
      num(0x42f7, 1),
      num(0x42f2, 4),
      num(0x42f3, 8),
      str(0x4282, 'webm'),
      num(0x4287, 4),
      num(0x4285, 2),
    );
    const duration = zero(8);
    new DataView(duration.buffer).setFloat64(0, (count * 1000) / fps);
    const info = element(
      0x1549a966,
      num(0x2ad7b1, 1000000),
      str(0x4d80, 'Heartline'),
      str(0x5741, 'Heartline'),
      element(0x4489, duration),
    );
    const tracks = element(
      0x1654ae6b,
      element(
        0xae,
        num(0xd7, 1),
        num(0x73c5, 1),
        num(0x83, 1),
        num(0x9c, 0),
        num(0x55ee, 1),
        str(0x86, 'V_VP9'),
        num(0x23e383, Math.round(1e9 / fps)),
        element(0xe0, num(0xb0, w), num(0xba, h), num(0x53c0, 1)),
      ),
    );
    const clusters = [],
      cues = [];
    let position = info.length + tracks.length;
    const ms = (i) => Math.round((i * 1000) / fps);
    function addCluster(first, frames, alphas) {
      const blocks = frames.map((data, offset) => {
        const i = first + offset;
        const block = element(0xa1, bytes(0x81), u16(ms(i) - ms(first)), bytes(0), data);
        const alpha = element(0x75a1, element(0xa6, num(0xee, 1), element(0xa5, alphas[offset])));
        const ref = i === first ? zero(0) : element(0xfb, u16(ms(i - 1) - ms(i)));
        return element(0xa0, block, ref, alpha);
      });
      const cluster = element(0x1f43b675, num(0xe7, ms(first)), ...blocks);
      clusters.push(new Blob([cluster]));
      cues.push(
        element(0xbb, num(0xb3, ms(first)), element(0xb7, num(0xf7, 1), num(0xf1, position))),
      );
      position += cluster.length;
    }
    function finish() {
      const cueList = element(0x1c53bb6b, ...cues);
      const segment = join(u32(0x18538067), u32(0x10000000 + position + cueList.length));
      return new Blob([header, segment, info, tracks, ...clusters, cueList], { type: 'video/webm' });
    }
    return { addCluster, finish };
  }

  async function encoderConfig(type, width) {
    if (!window.VideoEncoder?.isConfigSupported || !window.VideoFrame) return null;
    const codec = type === 'webm'
      ? { codec: 'vp09.00.40.08' }
      : { codec: 'avc1.420028', avc: { format: 'avc' } };
    // Offline quality mode forbids frame drops for rate control. Keep
    // realtime-only implementations available with the same frame checks.
    for (const latencyMode of ['quality', 'realtime']) {
      const config = {
        ...codec,
        width,
        height: Overlay.heightFor(width),
        framerate: fps,
        latencyMode,
        bitrate: width === Overlay.widths.fullHD ? 9000000 : 5000000,
      };
      try {
        if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
      } catch {
        // Some older implementations reject unsupported configurations.
      }
    }
    return null;
  }
  async function supported(type, width) {
    return type === 'mov' || !!(await encoderConfig(type, width));
  }
  function checkAbort(signal) {
    if (signal.aborted) throw signal.reason || new DOMException('Export canceled', 'AbortError');
  }
  const yieldTask = () => new Promise((resolve) => setTimeout(resolve, 0));
  const timestamp = (i) => Math.round((i * 1e6) / fps);

  async function encode(project, type, width, signal, report) {
    checkAbort(signal);
    const mov = type === 'mov', vp9 = type === 'webm';
    const config = mov ? null : await encoderConfig(type, width);
    checkAbort(signal);
    if (!mov && !config) throw new Error('Unsupported video encoder');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    const height = (canvas.height = Overlay.heightFor(width));
    const ctx = canvas.getContext('2d', { willReadFrequently: type !== 'mp4' });
    const full = { x: 0, y: 0, width, height };
    const bounds = (mov || vp9) && Overlay.motionBounds(ctx, project);
    const timing = Overlay.schedule(project);
    const count = Math.round(timing.duration * fps);
    const output = vp9 ? webm(width, height, count) : movie(width, height);
    const frames = [], alphas = [], encoders = [];
    const groupSize = 2 * fps;
    let first = 0;
    const buffer = mov ? zero(width * height * 6 + height * 4 + 16) : null;
    const mask = vp9 ? zero(width * height * 1.5).fill(128) : null;
    let failure, avc, prev, previousState, stop;
    const stopped = new Promise((resolve) => { stop = resolve; });
    function closeEncoders() {
      stop();
      for (const encoder of encoders) {
        if (encoder.state !== 'closed') encoder.close();
      }
      encoders.length = 0;
    }
    function makeEncoder(target) {
      const encoder = new VideoEncoder({
        output(chunk, metadata) {
          if (failure || signal.aborted) return;
          // The two VP9 encoders can complete in different orders. Pair
          // by presentation timestamp, allowing sub-millisecond rounding.
          const index = Math.round(chunk.timestamp * fps / 1e6);
          const offset = index - first;
          if (offset < 0 || offset >= groupSize || index >= count || target[offset] ||
              Math.abs(chunk.timestamp - timestamp(index)) > 1000 ||
              (offset === 0 && chunk.type !== 'key')) {
            failure = new Error('Invalid video frame or missing keyframe');
            return;
          }
          const data = zero(chunk.byteLength);
          chunk.copyTo(data);
          if (vp9) target[offset] = data;
          else {
            target[offset] = true;
            output.add(data, chunk.type === 'key', index);
            if (metadata.decoderConfig?.description)
              avc = new Uint8Array(metadata.decoderConfig.description);
          }
        },
        error(error) {
          failure = error;
          stop();
        },
      });
      encoders.push(encoder);
      encoder.configure(config);
      return encoder;
    }
    async function finishGroup(end) {
      await Promise.race([Promise.all(encoders.map((e) => e.flush())), stopped]);
      checkAbort(signal);
      if (failure) throw failure;
      const expected = end - first;
      if (frames.filter(Boolean).length !== expected || (vp9 && alphas.filter(Boolean).length !== expected)) {
        throw new Error('Incomplete video stream');
      }
      if (vp9) output.addCluster(first, frames, alphas);
      frames.length = alphas.length = 0;
      first = end;
    }
    function send(encoder, frame, keyFrame) {
      try {
        encoder.encode(frame, { keyFrame });
      } finally {
        frame.close();
      }
    }
    signal.addEventListener('abort', closeEncoders);
    try {
      const colorEncoder = !mov && makeEncoder(frames);
      const alphaEncoder = vp9 && makeEncoder(alphas);
      let lastYield = performance.now();
      for (let i = 0; i < count; i++) {
        checkAbort(signal);
        if (failure) throw failure;
        const t = i / fps,
          keyFrame = i % groupSize === 0;
        const state = Overlay.sample(project, timing, t);
        const changed = Overlay.frameChanged(previousState, state);
        let area = full;
        if (changed) {
          if (bounds && previousState && !(mov && keyFrame))
            area = bounds.changes?.(previousState, state) ?? bounds;
          // WebM keeps the static color and alpha from the preceding frame.
          // Clear and redraw only the region whose channels will be updated.
          const clip = vp9 && (area.width < width || area.height < height);
          if (clip) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(area.x, area.y, area.width, area.height);
            ctx.clip();
          }
          Overlay.draw(ctx, project, state);
          if (clip) ctx.restore();
        }
        previousState = state;
        if (mov) {
          if (!changed && !keyFrame) output.add(holdFrame, false);
          else {
            const { data } = ctx.getImageData(area.x, area.y, area.width, area.height);
            const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
            // Keep the last pixels of the whole track, even when a bounce
            // updates just a few scanlines in the middle.
            const offset = (area.y - bounds.y) * bounds.width;
            const prior = keyFrame ? null : prev.subarray(offset, offset + pixels.length);
            output.add(animationFrame(buffer, data, pixels, prior, area), keyFrame);
            if (keyFrame) prev = cropPixels(pixels, width, bounds);
            else if (area.height === bounds.height) prev = pixels;
            else prev.set(pixels, offset);
          }
        } else {
          const init = { timestamp: timestamp(i), duration: timestamp(i + 1) - timestamp(i) };
          if (vp9) {
            // Carry unpremultiplied color and full-range alpha separately.
            if (changed) {
              const image = ctx.getImageData(area.x, area.y, area.width, area.height);
              const data = image.data;
              for (let row = 0, j = 3; row < area.height; row++) {
                const start = (area.y + row) * width + area.x;
                for (let k = start; k < start + area.width; k++, j += 4) {
                  mask[k] = data[j];
                  data[j] = 255;
                }
              }
              ctx.putImageData(image, area.x, area.y);
            }
            send(
              alphaEncoder,
              new VideoFrame(mask, {
                ...init,
                format: 'I420',
                codedWidth: width,
                codedHeight: height,
                colorSpace: { fullRange: true, matrix: 'bt709' },
              }),
              keyFrame,
            );
          } else if (changed) {
            ctx.globalCompositeOperation = 'destination-over';
            ctx.fillStyle = '#00ff00';
            ctx.fillRect(0, 0, width, height);
            ctx.globalCompositeOperation = 'source-over';
          }
          send(colorEncoder, new VideoFrame(canvas, init), keyFrame);
          while (encoders.some((e) => e.encodeQueueSize > 4)) {
            if (failure) throw failure;
            checkAbort(signal);
            await yieldTask();
          }
          if ((i + 1) % groupSize === 0 || i + 1 === count) await finishGroup(i + 1);
        }
        if (performance.now() - lastYield > 24) {
          report(i / count);
          await yieldTask();
          lastYield = performance.now();
        }
      }
      checkAbort(signal);
      if (type === 'mp4' && !avc) throw new Error('Missing AVC configuration');
      report(1);
      return output.finish(avc);
    } finally {
      signal.removeEventListener('abort', closeEncoders);
      closeEncoders();
      canvas.width = canvas.height = 0;
    }
  }
  return { supported, encode, fps };
})();
