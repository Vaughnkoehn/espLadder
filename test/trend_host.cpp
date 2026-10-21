// Host test for firmware/src/trend_core.h: prints a fixed scenario, test/run.js compares it with editor/js/trend.js.
#include <stdio.h>
#include "trend_core.h"
static void run(int mode, uint32_t every, uint32_t pre, uint32_t post, int stopAt) {
  static int32_t buf[4000];
  int32_t dt[8] = {0};
  uint16_t slots[3] = {1, 2, 3};
  TrendCore t; t.arm(buf, 3, slots, every, pre, post, 0, mode);
  for (int k = 0; k < 60; k++) {
    dt[0] = (k >= 20 && k < 30) || k >= 45 ? 1 : 0; dt[1] = k; dt[2] = -k * 3; dt[3] = k % 2;
    t.sample(dt, 1000u * k + 4294960000u);  // time wraps
    if (k == stopAt) t.stop();
  }
  printf("m%d e%u p%u q%u: state %d n %u trig %d |", mode, (unsigned)every, (unsigned)pre, (unsigned)post, t.state, (unsigned)t.count(), t.trigPos());
  for (uint32_t i = 0; i < t.count(); i++) { const int32_t* r = t.row(i); printf(" %d:%d:%d:%d", (int)r[0], r[1], r[2], r[3]); }
  printf("\n");
}
// Free running: no trigger, never ends, the ring keeps the newest cap samples. Prints what the editor
// would read from a cursor, the way GET /api/trend?from= answers.
static void runFree(uint32_t every, uint32_t cap, uint32_t scans, uint32_t from) {
  static int32_t buf[4000];
  int32_t dt[8] = {0};
  uint16_t slots[3] = {1, 2, 3};
  TrendCore t; t.armRun(buf, 3, slots, every, cap);
  for (uint32_t k = 0; k < scans; k++) {
    dt[0] = (k >= 20 && k < 30) ? 1 : 0; dt[1] = (int32_t)k; dt[2] = -(int32_t)k * 3; dt[3] = k % 2;
    t.sample(dt, 1000u * k + 4294960000u);  // time wraps
  }
  uint32_t first = t.firstAbs(), a = from < first ? first : from;
  printf("run e%u c%u s%u f%u: state %d free %d n %u first %u written %u |",
         (unsigned)every, (unsigned)cap, (unsigned)scans, (unsigned)from, t.state, t.freeRun ? 1 : 0,
         (unsigned)t.count(), (unsigned)first, (unsigned)t.written);
  for (uint32_t i = a; i < t.written; i++) { const int32_t* r = t.rowAbs(i); printf(" %d:%d:%d:%d", (int)r[0], r[1], r[2], r[3]); }
  printf("\n");
}
int main() {
  run(TM_NONE, 1, 0, 4, -1);
  run(TM_RISE, 1, 5, 6, -1);
  run(TM_FALL, 1, 3, 3, -1);
  run(TM_CHANGE, 2, 2, 4, -1);
  run(TM_TRUE, 1, 4, 2, -1);
  run(TM_FALSE, 1, 2, 2, -1);
  run(TM_RISE, 1, 30, 30, -1);   // second rise at 45 never completes: stays TRIG/DONE depending on post
  run(TM_RISE, 1, 5, 20, 30);    // stopped by hand after trigger
  run(TM_RISE, 1, 5, 20, 10);    // stopped before the trigger
  runFree(1, 10, 6, 0);          // ring not full yet, read everything
  runFree(1, 10, 25, 0);         // cursor far behind: clamped to the oldest kept
  runFree(1, 10, 25, 20);        // normal: only what is new
  runFree(2, 8, 30, 10);         // every other scan
  runFree(1, 10, 25, 99);        // cursor past the end: nothing new
  return 0;
}
