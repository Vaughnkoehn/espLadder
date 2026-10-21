// Host test for firmware/src/ioext_core.h: prints a fixed scenario, test/run.js compares it with editor/js/ioext.js.
#include <stdio.h>
#include "ioext_core.h"
int main() {
  struct { int edge; unsigned filter; } cfg[] = {{0, 0}, {1, 0}, {2, 0}, {0, 500}, {2, 300}};
  // (level, time us): a clean 1 kHz, 30% duty train, then bounce, then a gap and wrap of the 32 bit timer
  unsigned long long ev[][2] = {{1, 1000}, {0, 1300}, {1, 2000}, {0, 2300}, {1, 3000}, {0, 3300}, {1, 3100000},
                                {0, 3100200}, {1, 3100300}, {0, 3100400}, {1, 3100900}, {0, 4294967200ull}, {1, 4294967290ull}, {0, 100ull}};
  for (auto& c : cfg) {
    PulseCore p; p.init((uint8_t)c.edge, c.filter);
    for (auto& e : ev) p.onEdge(e[0] != 0, (uint32_t)e[1]);
    printf("pulse e%d f%u: count %u rises %u high %u low %u period %u w1 %.0f w0 %.0f\n", c.edge, c.filter, (unsigned)p.count, (unsigned)p.rises, (unsigned)p.highUs, (unsigned)p.lowUs, (unsigned)p.periodUs, p.widthUs(true), p.widthUs(false));
  }
  PulseCore q; q.init(0, 0);
  float hz[8]; int k = 0;
  unsigned t = 0;
  for (int ms = 0; ms <= 3000; ms += 50) {
    // 20 Hz for the first 1.5 s, then stopped
    if (ms < 1500 && ms % 50 == 0) { q.onEdge(true, ms * 1000u); q.onEdge(false, ms * 1000u + 10000u); }
    t = ms;
    float f = q.freq(t, 500);
    if (ms % 500 == 0 && k < 8) hz[k++] = f;
  }
  printf("freq:"); for (int i = 0; i < k; i++) printf(" %.3f", hz[i]); printf("\n");
  printf("scale: %.4f %.4f %.4f %.4f %.4f\n", iox_scale(2048, 0, 4095, 0, 100), iox_scale(-5, 0, 4095, 0, 100), iox_scale(5000, 0, 4095, 4, 20), iox_scale(1, 5, 5, 7, 9), iox_scale(819, 819, 4095, 4, 20));
  printf("duty: %u %u %u %u %u dac %u %u\n", (unsigned)iox_duty(0, 10), (unsigned)iox_duty(50, 10), (unsigned)iox_duty(100, 10), (unsigned)iox_duty(150, 10), (unsigned)iox_duty(-3, 10), (unsigned)iox_dac(50), (unsigned)iox_dac(100));
  return 0;
}
