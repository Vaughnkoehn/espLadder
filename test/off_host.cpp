// Drives generated library glue the way the VM does: for each character of the sequence, "1" means the function was
// called this scan (its rung was true) and "0" means it was not; lvm_lib_post() runs after each scan. The stub library in
// the manifest prints what it is asked to do.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "ladder_vm.h"
int main(int argc, char** argv) {
  if (argc < 3) return 2;
  LvmLib l; memset(&l, 0, sizeof l);
  strcpy(l.name, "led"); l.hash = (uint32_t)strtoul(argv[1], nullptr, 10);
  int e = lvm_lib_attach(0, &l);
  if (e) { printf("ATTACH_ERR %d\n", e); return 1; }
  for (const char* s = argv[2]; *s; s++) {
    if (*s == '1') { LvmArg a[1]; a[0].s = nullptr; a[0].i = 0x42480000; int32_t r = 0; lvm_lib_call(0, 0, a, 1, &r); }   // set(50.0f)
    if (*s == '2') { int32_t r = 0; lvm_lib_call(0, 1, nullptr, 0, &r); }                                                 // the function with no off
    printf("scan %c\n", *s);
    lvm_lib_post();
  }
  lvm_lib_detach();
  return 0;
}
