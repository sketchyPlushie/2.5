export type RawLayer = {
  name: string;
  left: number;
  top: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  hidden: boolean;
  opacity: number;
};

class Cursor {
  view: DataView;
  bytes: Uint8Array;
  o = 0;

  constructor(buffer: ArrayBuffer) {
    this.view = new DataView(buffer);
    this.bytes = new Uint8Array(buffer);
  }

  u8() {
    return this.view.getUint8(this.o++);
  }
  i8() {
    return this.view.getInt8(this.o++);
  }
  u16() {
    const v = this.view.getUint16(this.o);
    this.o += 2;
    return v;
  }
  i16() {
    const v = this.view.getInt16(this.o);
    this.o += 2;
    return v;
  }
  u32() {
    const v = this.view.getUint32(this.o);
    this.o += 4;
    return v;
  }
  i32() {
    const v = this.view.getInt32(this.o);
    this.o += 4;
    return v;
  }
  ascii(n: number) {
    let s = "";
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8());
    return s;
  }
  slice(n: number) {
    const out = this.bytes.subarray(this.o, this.o + n);
    this.o += n;
    return out;
  }
}

function pascalName(cur: Cursor) {
  const len = cur.u8();
  const raw = cur.ascii(len);
  const padded = (1 + len + 3) & ~3;
  const consumed = 1 + len;
  if (padded > consumed) cur.o += padded - consumed;
  return raw.replace(/\0/g, "");
}

function decodeRle(src: Uint8Array, width: number, height: number, cursorStartLengths: boolean): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height);
  let o = 0;
  if (cursorStartLengths) {
    const counts: number[] = [];
    const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
    for (let y = 0; y < height; y++) counts.push(view.getUint16(y * 2));
    o = height * 2;
    for (let y = 0; y < height; y++) {
      const end = o + counts[y];
      let x = 0;
      const row = y * width;
      while (o < end && x < width) {
        const n = src[o] > 127 ? src[o] - 256 : src[o];
        o++;
        if (n >= 0) {
          const count = n + 1;
          for (let i = 0; i < count && x < width; i++) out[row + x++] = src[o++];
        } else if (n > -128) {
          const count = 1 - n;
          const v = src[o++];
          for (let i = 0; i < count && x < width; i++) out[row + x++] = v;
        }
      }
      o = end;
    }
    return out;
  }
  return out;
}

async function inflateZlib(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This PSD uses ZIP layers, which this browser cannot inflate.");
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate"));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

function unpredict(bytes: Uint8ClampedArray, width: number, height: number) {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 1; x < width; x++) bytes[row + x] = (bytes[row + x] + bytes[row + x - 1]) & 255;
  }
}

async function decodeChannel(
  compression: number,
  data: Uint8Array,
  width: number,
  height: number,
): Promise<Uint8ClampedArray> {
  if (width === 0 || height === 0) return new Uint8ClampedArray(0);
  if (compression === 0) return new Uint8ClampedArray(data.subarray(0, width * height));
  if (compression === 1) return decodeRle(data, width, height, true);
  if (compression === 2 || compression === 3) {
    const raw = await inflateZlib(data);
    const plane = new Uint8ClampedArray(raw.subarray(0, width * height));
    if (compression === 3) unpredict(plane, width, height);
    return plane;
  }
  throw new Error(`Unsupported PSD layer compression (${compression}).`);
}

export async function parsePsd(buffer: ArrayBuffer): Promise<{ width: number; height: number; layers: RawLayer[] }> {
  const cur = new Cursor(buffer);
  const sig = cur.ascii(4);
  if (sig !== "8BPS") throw new Error("That file is not a PSD.");
  const version = cur.u16();
  if (version !== 1) throw new Error("PSB (large) documents are not supported — save as a PSD.");
  cur.o += 6;
  const channels = cur.u16();
  const height = cur.u32();
  const width = cur.u32();
  const depth = cur.u16();
  const colorMode = cur.u16();
  if (depth !== 8 || colorMode !== 3) {
    throw new Error("Only 8-bit RGB PSDs can be imported.");
  }
  if (channels < 3) throw new Error("This PSD does not have enough color channels.");

  const colorLen = cur.u32();
  cur.o += colorLen;
  const resLen = cur.u32();
  cur.o += resLen;
  const maskLen = cur.u32();
  if (maskLen === 0) throw new Error("This PSD has no layers. Keep each part on its own layer.");
  const layerInfoLen = cur.u32();
  if (layerInfoLen === 0) throw new Error("This PSD has no layers. Keep each part on its own layer.");

  let count = cur.i16();
  if (count < 0) count = -count;

  type Chan = { id: number; length: number };
  type Rec = {
    top: number;
    left: number;
    bottom: number;
    right: number;
    channels: Chan[];
    hidden: boolean;
    opacity: number;
    name: string;
  };
  const records: Rec[] = [];

  for (let i = 0; i < count; i++) {
    const top = cur.i32();
    const left = cur.i32();
    const bottom = cur.i32();
    const right = cur.i32();
    const nChan = cur.u16();
    const chans: Chan[] = [];
    for (let c = 0; c < nChan; c++) {
      chans.push({ id: cur.i16(), length: cur.u32() });
    }
    const blendSig = cur.ascii(4);
    if (blendSig !== "8BIM") throw new Error("Unexpected layer block in this PSD.");
    cur.o += 4;
    const opacity = cur.u8();
    cur.u8();
    const flags = cur.u8();
    cur.u8();
    const extraLen = cur.u32();
    const extraEnd = cur.o + extraLen;
    const maskSize = cur.u32();
    cur.o += maskSize;
    const blendSize = cur.u32();
    cur.o += blendSize;
    let name = pascalName(cur);
    while (cur.o + 12 <= extraEnd) {
      const blockSig = cur.ascii(4);
      const key = cur.ascii(4);
      const len = cur.u32();
      if (blockSig !== "8BIM" && blockSig !== "8B64") {
        cur.o = extraEnd;
        break;
      }
      if (key === "luni" && len >= 4) {
        const countChars = cur.u32();
        let uni = "";
        const n = Math.min(countChars, Math.floor((len - 4) / 2));
        for (let k = 0; k < n; k++) uni += String.fromCharCode(cur.u16());
        if (uni) name = uni;
        const consumed = 4 + n * 2;
        if (len > consumed) cur.o += len - consumed;
      } else {
        cur.o += len;
      }
      if (len % 2 === 1) cur.o += 1;
    }
    cur.o = extraEnd;
    records.push({
      top,
      left,
      bottom,
      right,
      channels: chans,
      hidden: (flags & 0x02) !== 0,
      opacity,
      name: name || `Layer ${i + 1}`,
    });
  }

  const decoded: RawLayer[] = [];
  for (const rec of records) {
    const w = Math.max(0, rec.right - rec.left);
    const h = Math.max(0, rec.bottom - rec.top);
    const planes = new Map<number, Uint8ClampedArray>();
    for (const ch of rec.channels) {
      if (ch.length < 2) continue;
      const start = cur.o;
      const compression = cur.u16();
      const payload = cur.slice(Math.max(0, ch.length - 2));
      if (cur.o < start + ch.length) cur.o = start + ch.length;
      if (cur.o > start + ch.length) cur.o = start + ch.length;
      if (w > 0 && h > 0 && !rec.hidden) {
        planes.set(ch.id, await decodeChannel(compression, payload, w, h));
      }
    }
    if (rec.hidden || w === 0 || h === 0) continue;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const r = planes.get(0);
    const g = planes.get(1);
    const b = planes.get(2);
    const a = planes.get(-1);
    if (!r || !g || !b) continue;
    const op = rec.opacity / 255;
    for (let p = 0; p < w * h; p++) {
      rgba[p * 4] = r[p];
      rgba[p * 4 + 1] = g[p];
      rgba[p * 4 + 2] = b[p];
      const alpha = a ? a[p] / 255 : 1;
      rgba[p * 4 + 3] = Math.round(alpha * op * 255);
    }
    decoded.push({
      name: rec.name,
      left: rec.left,
      top: rec.top,
      width: w,
      height: h,
      rgba,
      hidden: false,
      opacity: rec.opacity,
    });
  }

  if (decoded.length === 0) throw new Error("No visible layers with pixels were found in that PSD.");
  return { width, height, layers: decoded };
}
