// Trend recorder core: samples chosen data table slots every Nth scan into a ring buffer, with a trigger and
// pre/post history. No Arduino dependency (host tested, test/trend_host.cpp). JS mirror: editor/js/trend.js.
// One sample = 1 word of time (us, wraps) + nch value words. Capacity must be >= pre + 1 + post samples.
#pragma once
#include <stdint.h>
#include <stddef.h>
enum { TR_IDLE = 0, TR_ARMED = 1, TR_TRIG = 2, TR_DONE = 3, TR_RUN = 4 };
enum { TM_NONE = 0, TM_RISE = 1, TM_FALL = 2, TM_CHANGE = 3, TM_TRUE = 4, TM_FALSE = 5 };
#define TREND_MAXCH 16
struct TrendCore {
  int state = TR_IDLE;
  int nch = 0; uint16_t slot[TREND_MAXCH];
  uint32_t every = 1, pre = 0, post = 0, cap = 0;
  int trigSlot = -1, trigMode = TM_NONE;
  int32_t* buf = nullptr;
  uint32_t scanN = 0, written = 0;   // samples written since arm
  uint32_t trigAbs = 0, postLeft = 0;
  int32_t prevTrig = 0; bool havePrev = false, fired = false;
  bool freeRun = false;  // started by armRun: no trigger, no end, read with a cursor
  void arm(int32_t* b, int nChannels, const uint16_t* slots, uint32_t ev, uint32_t preN, uint32_t postN, int tSlot, int tMode) {
    buf = b; nch = nChannels > TREND_MAXCH ? TREND_MAXCH : nChannels;
    for (int i = 0; i < nch; i++) slot[i] = slots[i];
    every = ev ? ev : 1; pre = preN; post = postN; cap = pre + 1 + post;
    trigSlot = tSlot; trigMode = tMode;
    scanN = 0; written = 0; trigAbs = 0; postLeft = 0; havePrev = false; prevTrig = 0;
    fired = false; freeRun = false; state = TR_ARMED;
  }
  // Free running: no trigger and no end. The ring keeps the newest cap samples and the editor reads
  // what is new since the last read (written is a running count, so it is also the cursor).
  void armRun(int32_t* b, int nChannels, const uint16_t* slots, uint32_t ev, uint32_t capSamples) {
    buf = b; nch = nChannels > TREND_MAXCH ? TREND_MAXCH : nChannels;
    for (int i = 0; i < nch; i++) slot[i] = slots[i];
    every = ev ? ev : 1; pre = 0; post = 0; cap = capSamples ? capSamples : 1;
    trigSlot = -1; trigMode = TM_NONE;
    scanN = 0; written = 0; trigAbs = 0; postLeft = 0; havePrev = false; prevTrig = 0;
    fired = false; freeRun = true; state = TR_RUN;
  }
  void stop() { if (state == TR_ARMED || state == TR_TRIG || state == TR_RUN) state = TR_DONE; }
  size_t words() const { return (size_t)cap * (1 + nch); }
  uint32_t count() const { return written < cap ? written : cap; }
  // Index (in time order) of the trigger sample, or -1 when stopped by hand before a trigger.
  int trigPos() const {
    if (state == TR_ARMED || written == 0) return -1;
    uint32_t first = written - count();
    return trigAbs >= first && fired ? (int)(trigAbs - first) : -1;
  }
  // Call once per scan, after the scan.
  void sample(const int32_t* dt, uint32_t nowUs) {
    if (state != TR_ARMED && state != TR_TRIG && state != TR_RUN) return;
    if (++scanN % every) return;
    if (state == TR_RUN) {  // no trigger to test, just keep writing
      int32_t* r = buf + (size_t)(written % cap) * (1 + nch);
      r[0] = (int32_t)nowUs;
      for (int i = 0; i < nch; i++) r[1 + i] = dt[slot[i]];
      written++;
      return;
    }
    int32_t tv = trigSlot >= 0 ? dt[trigSlot] : 0;
    bool go = false;
    if (state == TR_ARMED) {
      switch (trigMode) {
        case TM_NONE: go = true; break;
        case TM_RISE: go = havePrev && prevTrig == 0 && tv != 0; break;
        case TM_FALL: go = havePrev && prevTrig != 0 && tv == 0; break;
        case TM_CHANGE: go = havePrev && prevTrig != tv; break;
        case TM_TRUE: go = tv != 0; break;
        case TM_FALSE: go = tv == 0; break;
      }
      prevTrig = tv; havePrev = true;
    }
    uint32_t idx = written % cap;
    int32_t* row = buf + (size_t)idx * (1 + nch);
    row[0] = (int32_t)nowUs;
    for (int i = 0; i < nch; i++) row[1 + i] = dt[slot[i]];
    if (state == TR_ARMED && go) { state = TR_TRIG; trigAbs = written; postLeft = post; fired = true; }
    else if (state == TR_TRIG) { if (postLeft) postLeft--; }
    written++;
    if (state == TR_TRIG && postLeft == 0) state = TR_DONE;
  }
  // Absolute addressing for a running trend: samples are numbered from the start, firstAbs() is the
  // oldest still in the ring. The editor asks for everything from its cursor; a cursor below firstAbs
  // means it was away too long and lost samples.
  uint32_t firstAbs() const { return written - count(); }
  const int32_t* rowAbs(uint32_t a) const { return buf + (size_t)(a % cap) * (1 + nch); }
  // Time ordered access: row k (0 = oldest kept).
  const int32_t* row(uint32_t k) const {
    uint32_t first = written - count();
    return buf + (size_t)((first + k) % cap) * (1 + nch);
  }
};
