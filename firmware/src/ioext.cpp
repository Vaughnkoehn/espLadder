#include <Arduino.h>
#include "ioext.h"

// ---- pulse input: one GPIO interrupt on every edge ----
static void IRAM_ATTR pulseIsr(void* a) {
  PulseIn* p = (PulseIn*)a;
  p->core.onEdge(digitalRead(p->pin) != 0, micros());
}
PulseIn::PulseIn(int pin_, int edge, int filterUs, int pull_) : pin(pin_), pull(pull_) {
  core.init((uint8_t)(edge < 0 ? 0 : edge), (uint32_t)(filterUs < 0 ? 0 : filterUs));
}
void PulseIn::begin() {
  pinMode(pin, pull == 1 ? INPUT_PULLUP : pull == 2 ? INPUT_PULLDOWN : INPUT);
  attachInterruptArg(digitalPinToInterrupt(pin), pulseIsr, this, CHANGE);
}
PulseIn::~PulseIn() { detachInterrupt(digitalPinToInterrupt(pin)); }

// ---- analog input ----
AnalogIn::AnalogIn(int pin_, int samples_, int atten_) : pin(pin_), samples(samples_ < 1 ? 1 : samples_ > 64 ? 64 : samples_), atten(atten_) {}
void AnalogIn::begin() {
  pinMode(pin, INPUT);
  analogSetPinAttenuation(pin, (adc_attenuation_t)(atten < 0 ? 0 : atten > 3 ? 3 : atten));  // 0 0dB, 1 2.5dB, 2 6dB, 3 11dB
}
int AnalogIn::raw() {
  uint32_t sum = 0;
  for (int i = 0; i < samples; i++) sum += analogRead(pin);
  return (int)(sum / (uint32_t)samples);
}
int AnalogIn::mv() {
  uint32_t sum = 0;
  for (int i = 0; i < samples; i++) sum += analogReadMilliVolts(pin);
  return (int)(sum / (uint32_t)samples);
}

// ---- PWM / DAC output ----
static int nextPwmChannel = 0;
#define PWM_BITS 10
AnalogOut::AnalogOut(int pin_, int freq_, int mode_) : pin(pin_), freq(freq_ < 1 ? 1000 : freq_), mode(mode_), ch(-1) {}
void AnalogOut::begin() {
  if (mode == 1) return;  // the DAC needs no setup
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcAttach(pin, freq, PWM_BITS);
#else
  ch = nextPwmChannel++ % 16;
  ledcSetup(ch, freq, PWM_BITS);
  ledcAttachPin(pin, ch);
#endif
  set(0);
}
void AnalogOut::set(float percent) {
  if (mode == 1) {
#if defined(CONFIG_IDF_TARGET_ESP32)
    dacWrite(pin, iox_dac(percent));
#endif
    return;
  }
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(pin, iox_duty(percent, PWM_BITS));
#else
  if (ch >= 0) ledcWrite(ch, iox_duty(percent, PWM_BITS));
#endif
}
AnalogOut::~AnalogOut() {
  if (mode == 1) return;
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcDetach(pin);
#else
  if (ch >= 0) ledcDetachPin(pin);
#endif
}
