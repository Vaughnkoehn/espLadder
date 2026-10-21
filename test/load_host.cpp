// Host test for firmware/src/load_core.h. It checks itself and prints one "ok" or "FAIL" line per case;
// test/run.js builds it with g++ when one is there and fails on any line that does not start with ok.
// The expected values are ranges, not exact numbers, because what matters is that a quiet core reads near 0,
// a saturated one reads 100, and the ones in between land where the scenario says they should.
#include <stdio.h>
#include "load_core.h"

static int bad = 0;
static void expect(const char* name, unsigned got, unsigned lo, unsigned hi) {
  bool good = got >= lo && got <= hi;
  if (!good) bad++;
  printf("%s %s: %u (want %u to %u)\n", good ? "ok" : "FAIL", name, got, lo, hi);
}

// Walk a window of spanUs microseconds from t0. The core is idle for idleRun microseconds at a time, with the hook
// called every hookUs while idle, then busy for busyRun microseconds with no hook calls at all (the idle task is
// not running, so nothing calls the hook). Returns the busy percent LoadCore reports for the whole window.
static unsigned window(uint32_t t0, uint32_t spanUs, uint32_t idleRun, uint32_t busyRun, uint32_t hookUs) {
  LoadCore c; c.init(100);
  uint32_t t = t0, end = t0 + spanUs;
  c.read(t);  // take the baseline, the way the first pass through the slow device tags does
  while ((int32_t)(end - t) > 0) {
    for (uint32_t i = 0; i < idleRun && (int32_t)(end - t) > 0; i += hookUs) { c.idle(t); t += hookUs; }
    t += busyRun;
  }
  return c.read(end);
}

int main() {
  const uint32_t S = 1000000u;  // a one second window, the beat the firmware reads it on
  expect("quiet", window(S, S, S, 0u, 2u), 0u, 2u);                  // hook running all the way through
  expect("saturated", window(S, S, 0u, 1000u, 2u), 100u, 100u);      // nothing ever calls the hook
  expect("half", window(S, S, 1000u, 1000u, 2u), 45u, 55u);          // 1 ms idle, 1 ms busy, over and over
  expect("quarter idle", window(S, S, 500u, 1500u, 2u), 70u, 80u);
  expect("three quarters idle", window(S, S, 1500u, 500u, 2u), 20u, 30u);
  expect("across the clock wrap", window(4294867296u, S, S, 0u, 2u), 0u, 2u);  // micros() rolls over mid window
  // The known blind spot, pinned on purpose: a busy burst shorter than the 100 us cutoff cannot be told apart
  // from the idle task going round again, so 50 us of work every 100 us still reads quiet. If the cutoff
  // changes, this is the line that should make someone think about it.
  expect("bursts under the cutoff", window(S, S, 50u, 50u, 2u), 0u, 2u);

  LoadCore c; c.init(100);
  c.read(S);
  expect("window under 1 ms", c.read(S + 500u), 0u, 0u);             // too short to say anything
  LoadCore d; d.init(100);
  d.read(S);
  expect("window over 5 s", d.read(9000000u), 0u, 0u);               // too long to say anything
  // More idle than wall clock cannot really happen, but it must clamp instead of wrapping round to 255.
  LoadCore e; e.init(1000000u);
  e.read(0u);
  e.idle(0u); e.idle(900000u);                                       // a 900 ms "idle" gap inside a 100 ms window
  expect("more idle than clock", e.read(100000u), 0u, 0u);
  printf("%s\n", bad ? "FAIL some cases" : "ok all cases");
  return bad ? 1 : 0;
}
