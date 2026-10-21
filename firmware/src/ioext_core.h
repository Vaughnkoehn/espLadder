// Pure helpers for pulse measuring, analog scaling and PWM/DAC output. No Arduino dependency, tested on a PC
// (test/ioext_host.cpp). The classes that use them are in ioext.h / ioext.cpp.
#pragma once
#include <stdint.h>

#define IOX_INLINE inline __attribute__((always_inline))

// Edge timing for one pin. onEdge() is called from a GPIO interrupt on EVERY edge (level = new level, nowUs = micros()).
// edge: 0 count rising, 1 count falling, 2 count both. filterUs ignores edges closer than that to the last accepted one
// (contact bounce). All fields are 32 bit so the scan task can read them while the interrupt updates them.
struct PulseCore {
  volatile uint32_t count, rises;
  volatile uint32_t highUs, lowUs, periodUs;
  volatile uint32_t lastRise, lastFall, lastAccept;
  volatile uint8_t seenRise, seenFall, seenAny;
  uint32_t filterUs;
  uint8_t edge;
  uint32_t gateLast, gateRises;
  float hz;
  uint8_t gateInit;

  void init(uint8_t e, uint32_t filter) {
    count = rises = highUs = lowUs = periodUs = lastRise = lastFall = lastAccept = 0;
    seenRise = seenFall = seenAny = 0;
    filterUs = filter; edge = e > 2 ? 2 : e;
    gateLast = gateRises = 0; hz = 0; gateInit = 0;
  }
  IOX_INLINE void onEdge(bool level, uint32_t nowUs) {
    if (seenAny && filterUs && (uint32_t)(nowUs - lastAccept) < filterUs) return;
    seenAny = 1; lastAccept = nowUs;
    if (level) {
      if (seenRise) periodUs = nowUs - lastRise;
      if (seenFall) lowUs = nowUs - lastFall;
      lastRise = nowUs; seenRise = 1; rises = rises + 1;
      if (edge != 1) count = count + 1;
    } else {
      if (seenRise) highUs = nowUs - lastRise;
      lastFall = nowUs; seenFall = 1;
      if (edge != 0) count = count + 1;
    }
  }
  void reset() { count = 0; }
  float widthUs(bool high) const { return (float)(high ? highUs : lowUs); }
  // Frequency of rising edges in Hz, recomputed once per gate. Call it every scan; it holds the last value between gates.
  float freq(uint32_t nowMs, uint32_t gateMs) {
    if (gateMs < 10) gateMs = 10;
    if (!gateInit) { gateInit = 1; gateLast = nowMs; gateRises = rises; return hz; }
    uint32_t dt = nowMs - gateLast;
    if (dt >= gateMs) {
      hz = (float)(uint32_t)(rises - gateRises) * 1000.0f / (float)dt;
      gateLast = nowMs; gateRises = rises;
    }
    return hz;
  }
};

// Linear scaling of v from [inLo, inHi] to [outLo, outHi], clamped to the output range (4-20 mA, 0-10 V, sensor ranges).
static inline float iox_scale(float v, float inLo, float inHi, float outLo, float outHi) {
  if (inHi == inLo) return outLo;
  float f = (v - inLo) / (inHi - inLo);
  if (f < 0) f = 0;
  if (f > 1) f = 1;
  return outLo + f * (outHi - outLo);
}
// Percent (0..100) to a PWM duty value with the given resolution in bits, and to an 8 bit DAC value.
static inline uint32_t iox_duty(float percent, int bits) {
  if (!(percent > 0)) return 0;
  if (percent > 100) percent = 100;
  uint32_t mx = (1u << bits) - 1u;
  return (uint32_t)(percent * 0.01f * (float)mx + 0.5f);
}
static inline uint8_t iox_dac(float percent) { return (uint8_t)iox_duty(percent, 8); }
