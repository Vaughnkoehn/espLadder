// Pulse input, analog input and PWM/DAC output objects for the built in "pulse", "ain" and "aout" libraries
// (manifests in editor/js/libs.js). Created by the generated glue; settings come from the Libraries tab.
#pragma once
#include <stdint.h>
#include "ioext_core.h"

class PulseIn {
 public:
  PulseCore core;
  int pin, pull;
  PulseIn(int pin, int edge, int filterUs, int pull);
  ~PulseIn();
  void begin();
  void reset() { core.reset(); }
};
class AnalogIn {
 public:
  int pin, samples, atten;
  AnalogIn(int pin, int samples, int atten);
  void begin();
  int raw();  // average of `samples` readings, 0..4095
  int mv();   // calibrated millivolts
};
class AnalogOut {
 public:
  int pin, freq, mode, ch;  // mode 0 PWM (10 bit), 1 DAC (8 bit, original ESP32 pins 25 and 26 only)
  AnalogOut(int pin, int freq, int mode);
  ~AnalogOut();
  void begin();
  void set(float percent);
};
