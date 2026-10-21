// Host harness for lvm_apply_forces (firmware/src/ladder_vm.cpp). Prints the data table after each case,
// so test/run.js can compare it against applyForces in editor/js/vm.js. Build: g++ -o force_host force_host.cpp ladder_vm.cpp
#include <cstdio>
#include <cstring>
#include "../firmware/src/ladder_vm.h"

// The VM needs these symbols; forces never call a library.
int lvm_lib_attach(int, const LvmLib*) { return 0; }
void lvm_lib_detach(void) {}
void lvm_lib_post(void) {}
void lvm_lib_call(int, int, const LvmArg*, int, int32_t*) {}

static int32_t dt[LVM_DT_SIZE];

static void show(const char* name, int n, const LvmForce* f, int nSlots, int show_n) {
  for (int i = 0; i < 8; i++) dt[i] = 100 + i;
  lvm_apply_forces(dt, f, n, nSlots);
  printf("%s:", name);
  for (int i = 0; i < show_n; i++) printf(" %d", dt[i]);
  putchar('\n');
}

int main() {
  const LvmForce two[2] = { { 1, 1 }, { 3, -7 } };
  const LvmForce big[1] = { { 900, 5 } };
  const LvmForce edge[2] = { { 0, 0 }, { 7, 2147483647 } };
  show("two", 2, two, 8, 8);
  show("none", 0, two, 8, 8);          // n = 0 changes nothing
  show("null", 2, nullptr, 8, 8);      // no table changes nothing
  show("past", 1, big, 8, 8);          // a slot past nSlots is skipped
  show("edge", 2, edge, 8, 8);
  show("zeroslots", 2, two, 0, 8);     // nSlots 0 changes nothing
  show("negslots", 2, two, -3, 8);     // a negative nSlots changes nothing
  printf("force ok\n");
  return 0;
}
