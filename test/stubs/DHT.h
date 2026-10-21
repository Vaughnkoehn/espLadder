/*! @file DHT.h */
#ifndef DHT_H
#define DHT_H
#include "Arduino.h"
#define DHT22 22
class DHT {
public:
  DHT(uint8_t pin, uint8_t type, uint8_t count = 6);
  void begin(uint8_t usec = 55);
  float readTemperature(bool S = false, bool force = false);
  float convertCtoF(float);
  float readHumidity(bool force = false);
  bool read(bool force = false);
  String name() const { return "x"; }
  static float helper(int a) { return a; }
private:
  uint8_t _pin;
  void expectPulse(bool level);
};
#endif
// test implementation
inline DHT::DHT(uint8_t pin, uint8_t type, uint8_t) { _pin = pin; printf("dht new pin=%d type=%d\n", pin, type); }
inline void DHT::begin(uint8_t usec) { printf("dht begin %d\n", usec); }
inline float DHT::readTemperature(bool S, bool) { printf("dht temp pin=%d\n", _pin); return S ? 70.7f : 21.5f; }
inline float DHT::readHumidity(bool) { return 40.0f; }
inline float DHT::convertCtoF(float c) { return c * 1.8f + 32; }
inline bool DHT::read(bool) { return true; }
