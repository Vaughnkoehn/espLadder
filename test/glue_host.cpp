// Runs a package against the generated library glue (test/stubs print what the libraries are asked to do).
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#include <fstream>
#include "Arduino.h"
#include "U8g2lib.h"
#include "ladder_vm.h"
U8G2_SSD1306_128X64_NONAME_F_HW_I2C u8g2;
const char* lib_status_line() { return "STATUS"; }
int main(int argc, char** argv) {
  if (argc < 2) return 2;
  std::ifstream pf(argv[1]);
  std::string hex;
  pf >> hex;
  std::vector<uint8_t> bytes(hex.size() / 2);
  for (size_t i = 0; i < bytes.size(); i++) bytes[i] = (uint8_t)strtol(hex.substr(i * 2, 2).c_str(), nullptr, 16);
  static LvmProgram prog;
  int e = lvm_parse(bytes.data(), bytes.size(), &prog);
  if (e) { printf("PARSE_ERR %d\n", e); return 1; }
  e = lvm_libs_attach(&prog);
  if (e) { printf("ATTACH_ERR %d\n", e); return 1; }
  static int32_t dt[LVM_DT_SIZE];
  static LvmRuntime rt;
  lvm_reset(&prog, dt, &rt);
  lvm_scan(&prog, dt, &rt, 10);
  printf("slots:");
  for (int i = 0; i < prog.nSlots; i++) printf(" %d", dt[i]);
  printf("\n");
  lvm_lib_detach();
  return 0;
}
