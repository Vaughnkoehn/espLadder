// Host harness: reads a package (hex) and a list of test vectors, runs the firmware VM,
// prints the data table. Compared against the JS VM by test/run.js.
// Vector file lines: "<scans> <elapsedMs> <slot>=<int32> ..." means set slots, run N scans, print slots 0..nSlots-1.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <string>
#include <fstream>
#include <sstream>
#include <cstring>
#include "../firmware/src/ladder_vm.h"

// Fake library for the cross-check (the JS side has the same functions in test/run.js):
//   fn 0: ret = a0 + a1 (int)   fn 1: ret = a0 * 2 (float)   fn 2: ret = strlen(s) + a0 (int)   fn 3: nothing
static int g_posts = 0;
int lvm_lib_attach(int, const LvmLib* l) { return strcmp(l->name, "fake") == 0 ? 0 : LVM_E_LIBMISSING; }
void lvm_lib_detach(void) {}
void lvm_lib_post(void) { g_posts++; }
void lvm_lib_call(int inst, int fn, const LvmArg* a, int n, int32_t* ret) {
  (void)inst; (void)n;
  if (fn == 0) *ret = a[0].i + a[1].i;
  else if (fn == 1) { float f; memcpy(&f, &a[0].i, 4); f *= 2.0f; memcpy(ret, &f, 4); }
  else if (fn == 2) *ret = (int32_t)strlen(a[0].s) + a[1].i;
}

int main(int argc, char** argv) {
  if (argc < 3) return 2;
  std::ifstream pf(argv[1]);
  std::string hex;
  pf >> hex;
  std::vector<uint8_t> bytes(hex.size() / 2);
  for (size_t i = 0; i < bytes.size(); i++) bytes[i] = (uint8_t)strtol(hex.substr(i * 2, 2).c_str(), nullptr, 16);
  static LvmProgram prog;
  int e = lvm_parse(bytes.data(), bytes.size(), &prog);
  if (e) { printf("PARSE_ERR %d\n", e); return 1; }
  int le = lvm_libs_attach(&prog);
  if (le) { printf("PARSE_ERR %d\n", le); return 1; }
  static int32_t dt[LVM_DT_SIZE];
  static LvmRuntime rt;
  lvm_reset(&prog, dt, &rt);
  std::ifstream vf(argv[2]);
  std::string line;
  while (std::getline(vf, line)) {
    std::istringstream ls(line);
    int scans; unsigned elapsed;
    if (!(ls >> scans >> elapsed)) continue;
    std::string tok;
    while (ls >> tok) {
      size_t eq = tok.find('=');
      dt[atoi(tok.substr(0, eq).c_str())] = (int32_t)strtoll(tok.substr(eq + 1).c_str(), nullptr, 10);
    }
    for (int i = 0; i < scans; i++) lvm_scan(&prog, dt, &rt, elapsed);
    for (int i = 0; i < prog.nSlots; i++) printf(i ? " %d" : "%d", dt[i]);
    putchar('\n');
  }
  lvm_free(&prog);
  return 0;
}
