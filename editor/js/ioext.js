// JS mirror of firmware/src/ioext_core.h, used by Simulate and the tests. Keep the two in sync.
export class PulseSim {
  constructor(edge = 0, filterUs = 0) {
    this.edge = edge > 2 ? 2 : edge < 0 ? 0 : edge; this.filterUs = Math.max(0, filterUs);
    this.count = this.rises = 0; this.highUs = this.lowUs = this.periodUs = 0;
    this.lastRise = this.lastFall = this.lastAccept = 0; this.seenRise = this.seenFall = this.seenAny = false;
    this.gateLast = this.gateRises = 0; this.hz = 0; this.gateInit = false;
  }
  onEdge(level, nowUs) {
    nowUs = nowUs >>> 0;
    if (this.seenAny && this.filterUs && ((nowUs - this.lastAccept) >>> 0) < this.filterUs) return;
    this.seenAny = true; this.lastAccept = nowUs;
    if (level) {
      if (this.seenRise) this.periodUs = (nowUs - this.lastRise) >>> 0;
      if (this.seenFall) this.lowUs = (nowUs - this.lastFall) >>> 0;
      this.lastRise = nowUs; this.seenRise = true; this.rises = (this.rises + 1) >>> 0;
      if (this.edge !== 1) this.count = (this.count + 1) >>> 0;
    } else {
      if (this.seenRise) this.highUs = (nowUs - this.lastRise) >>> 0;
      this.lastFall = nowUs; this.seenFall = true;
      if (this.edge !== 0) this.count = (this.count + 1) >>> 0;
    }
  }
  reset() { this.count = 0; }
  widthUs(high) { return high ? this.highUs : this.lowUs; }
  freq(nowMs, gateMs) {
    if (gateMs < 10) gateMs = 10;
    if (!this.gateInit) { this.gateInit = true; this.gateLast = nowMs; this.gateRises = this.rises; return this.hz; }
    const dt = (nowMs - this.gateLast) >>> 0;
    if (dt >= gateMs) { this.hz = Math.fround(((this.rises - this.gateRises) >>> 0) * 1000 / dt); this.gateLast = nowMs; this.gateRises = this.rises; }
    return this.hz;
  }
}
export function ioxScale(v, inLo, inHi, outLo, outHi) {
  const f32 = Math.fround;
  if (inHi === inLo) return outLo;
  let f = f32(f32(v - inLo) / f32(inHi - inLo));
  if (f < 0) f = 0; if (f > 1) f = 1;
  return f32(outLo + f32(f * f32(outHi - outLo)));
}
export function ioxDuty(percent, bits) {
  if (!(percent > 0)) return 0;
  if (percent > 100) percent = 100;
  const mx = 2 ** bits - 1;
  return Math.floor(Math.fround(Math.fround(percent * 0.01) * mx) + 0.5);
}
