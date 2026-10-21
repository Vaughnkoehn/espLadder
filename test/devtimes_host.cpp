// Host harness for device tag entries and per-program timing in the firmware VM.
// Usage: devtimes_host <package.hex>. Prints: "in D dev N" then "dev slot src" lines, then "us a b c" after one scan with a fake clock (+10 per read).
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <string>
#include <fstream>
#include "../firmware/src/ladder_vm.h"

int lvm_lib_attach(int, const LvmLib*) { return 0; }
void lvm_lib_detach(void) {}
void lvm_lib_post(void) {}
void lvm_lib_call(int, int, const LvmArg*, int, int32_t*) {}
static uint32_t g_t = 0;
static uint32_t fakeClock(void) { g_t += 10; return g_t; }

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
  printf("in %d dev %d\n", prog.nIn, prog.nDev);
  for (int i = 0; i < prog.nDev; i++) printf("dev %d %d\n", prog.dev[i].slot, prog.dev[i].src);
  static int32_t dt[LVM_DT_SIZE];
  static LvmRuntime rt;
  lvm_reset(&prog, dt, &rt);
  lvm_set_clock(fakeClock);
  lvm_scan(&prog, dt, &rt, 10);
  printf("us");
  for (int i = 0; i < prog.nProg; i++) printf(" %u", rt.us[i]);
  printf("\nmax");
  for (int i = 0; i < prog.nProg; i++) printf(" %u", rt.usMax[i]);
  printf("\n");
  return 0;
}
