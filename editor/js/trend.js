// JS mirror of firmware/src/trend_core.h (same behaviour, compared in test/run.js). Used by Simulate mode and the mock device.
export const TR = { IDLE: 0, ARMED: 1, TRIG: 2, DONE: 3, RUN: 4 };
export const TM = { NONE: 0, RISE: 1, FALL: 2, CHANGE: 3, TRUE: 4, FALSE: 5 };
export const TREND_MAXCH = 16;
export class TrendCore {
  constructor() { this.state = TR.IDLE; this.nch = 0; this.slot = []; this.rows = []; }
  arm(slots, every, pre, post, trigSlot, trigMode) {
    this.slot = slots.slice(0, TREND_MAXCH); this.nch = this.slot.length;
    this.every = every || 1; this.pre = pre; this.post = post; this.cap = pre + 1 + post;
    this.trigSlot = trigSlot; this.trigMode = trigMode;
    this.scanN = 0; this.written = 0; this.trigAbs = 0; this.postLeft = 0; this.havePrev = false; this.prevTrig = 0; this.fired = false;
    this.freeRun = false;
    this.ring = new Array(this.cap); this.state = TR.ARMED;
  }
  // Free running: no trigger and no end. The ring keeps the newest cap samples and the editor reads
  // what is new since the last read (written is a running count, so it is also the cursor).
  armRun(slots, every, capSamples) {
    this.slot = slots.slice(0, TREND_MAXCH); this.nch = this.slot.length;
    this.every = every || 1; this.pre = 0; this.post = 0; this.cap = capSamples || 1;
    this.trigSlot = -1; this.trigMode = TM.NONE;
    this.scanN = 0; this.written = 0; this.trigAbs = 0; this.postLeft = 0; this.havePrev = false; this.prevTrig = 0; this.fired = false;
    this.freeRun = true;
    this.ring = new Array(this.cap); this.state = TR.RUN;
  }
  stop() { if (this.state === TR.ARMED || this.state === TR.TRIG || this.state === TR.RUN) this.state = TR.DONE; }
  count() { return Math.min(this.written, this.cap); }
  trigPos() { if (this.state === TR.ARMED || !this.written || !this.fired) return -1; const first = this.written - this.count(); return this.trigAbs >= first ? this.trigAbs - first : -1; }
  sample(dt, nowUs) {
    if (this.state !== TR.ARMED && this.state !== TR.TRIG && this.state !== TR.RUN) return;
    if (++this.scanN % this.every) return;
    if (this.state === TR.RUN) {  // no trigger to test, just keep writing
      const r = [nowUs | 0]; for (const s of this.slot) r.push(dt[s] | 0);
      this.ring[this.written % this.cap] = r;
      this.written++;
      return;
    }
    const tv = this.trigSlot >= 0 ? dt[this.trigSlot] | 0 : 0;
    let go = false;
    if (this.state === TR.ARMED) {
      switch (this.trigMode) {
        case TM.NONE: go = true; break;
        case TM.RISE: go = this.havePrev && this.prevTrig === 0 && tv !== 0; break;
        case TM.FALL: go = this.havePrev && this.prevTrig !== 0 && tv === 0; break;
        case TM.CHANGE: go = this.havePrev && this.prevTrig !== tv; break;
        case TM.TRUE: go = tv !== 0; break;
        case TM.FALSE: go = tv === 0; break;
      }
      this.prevTrig = tv; this.havePrev = true;
    }
    const row = [nowUs | 0]; for (const s of this.slot) row.push(dt[s] | 0);
    this.ring[this.written % this.cap] = row;
    if (this.state === TR.ARMED && go) { this.state = TR.TRIG; this.trigAbs = this.written; this.postLeft = this.post; this.fired = true; }
    else if (this.state === TR.TRIG && this.postLeft) this.postLeft--;
    this.written++;
    if (this.state === TR.TRIG && this.postLeft === 0) this.state = TR.DONE;
  }
  // Absolute addressing for a running trend (mirrors firstAbs/rowAbs in trend_core.h).
  firstAbs() { return this.written - this.count(); }
  // Everything from absolute sample `from` onward, with where the ring actually starts so the caller
  // can tell it missed some. Returns { first, written, rows }.
  rowsFrom(from) {
    const first = this.firstAbs();
    const a = Math.max(from, first), rows = [];
    for (let i = a; i < this.written; i++) rows.push(this.ring[i % this.cap]);
    return { first, written: this.written, rows };
  }
  // All kept samples in time order: [[timeUs, v0, v1...], ...]
  samples() { const n = this.count(), first = this.written - n, out = []; for (let k = 0; k < n; k++) out.push(this.ring[(first + k) % this.cap]); return out; }
}
