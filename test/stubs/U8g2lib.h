#pragma once
#include <stdio.h>
enum { u8g2_font_6x10_tf = 1, u8g2_font_7x13_tf = 2, u8g2_font_10x20_tf = 3 };
class U8G2_SSD1306_128X64_NONAME_F_HW_I2C {
 public:
  void clearBuffer() { puts("clear"); }
  void setFont(int f) { printf("font %d\n", f); }
  void drawStr(int x, int y, const char* s) { printf("text %d %d %s\n", x, y, s); }
  void drawLine(int a, int b, int c, int d) { printf("line %d %d %d %d\n", a, b, c, d); }
  void drawBox(int x, int y, int w, int h) { printf("box %d %d %d %d\n", x, y, w, h); }
  void drawFrame(int x, int y, int w, int h) { printf("frame %d %d %d %d\n", x, y, w, h); }
  void setContrast(int c) { printf("contrast %d\n", c); }
  void sendBuffer() { puts("send"); }
};
