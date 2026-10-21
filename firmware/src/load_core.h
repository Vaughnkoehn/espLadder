// How busy a CPU core is, from its FreeRTOS idle hook. No Arduino dependency, tested on a PC (test/load_host.cpp).
// Why it exists: the ladder scan has core 1 to itself, but a library with a task of its own shares core 0 with the
// web server, WiFi and mDNS. A library waiting for its turn there shows up nowhere in the scan statistics, so the
// ladder looks instant while the physical thing the library drives lags behind. This is the number that shows it.
#pragma once
#include <stdint.h>

// The idle hook runs whenever the core has nothing else to do, so the gap between two consecutive hook calls is
// time the core was genuinely idle. A gap of gapUs or more means something ran in between, so it is not counted.
// The hook MUST be registered so that it is called as fast as the idle loop can go (on ESP-IDF, by returning
// false from it). Called once per tick instead, every gap is a tick long, nothing is ever counted as idle and
// the core reads 100% busy whatever it is doing.
// Busy bursts shorter than that are counted as idle, which makes the number read a little low rather than alarmist.
// All times are microseconds from a free running clock, so they wrap every ~71 minutes; the unsigned subtractions
// below handle that. idleUs is written by the idle task and read by whoever calls read(), one writer each.
struct LoadCore {
  volatile uint32_t idleUs;
  uint32_t lastUs, atUs, atIdle, gapUs;
  bool started;

  void init(uint32_t gap) { idleUs = 0; lastUs = atUs = atIdle = 0; gapUs = gap ? gap : 1; started = false; }
  // Call this from the core's idle hook, with the current microsecond clock.
  void idle(uint32_t nowUs) {
    uint32_t d = nowUs - lastUs;
    lastUs = nowUs;
    if (started && d < gapUs) idleUs += d;
    started = true;
  }
  // Percent of the time since the previous read that the core was busy, 0 to 100. Call it on a steady beat,
  // once a second or so: the window is whatever passed since last time.
  uint8_t read(uint32_t nowUs) {
    uint32_t span = nowUs - atUs, used = idleUs - atIdle;
    atUs = nowUs; atIdle = idleUs;
    if (span < 1000u || span > 5000000u) return 0;  // the first read, or too long a gap to say anything
    if (used > span) used = span;                   // more idle than wall clock cannot happen, but never wrap
    return (uint8_t)(100u - used * 100u / span);
  }
};
