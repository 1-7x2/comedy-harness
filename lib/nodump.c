// Core-dump protection that must run from inside the process (lib/nodump.js loads this file).
// A launcher wrapper cannot do it: execve resets "dumpable", and the core limit belongs to the process itself.
#if defined(__linux__)
#include <sys/prctl.h>
#endif
#include <sys/resource.h>

#if defined(__linux__) || defined(__APPLE__)
__attribute__((constructor)) static void comedy_disable_core_dumps(void) {
#if defined(__linux__)
  // A non-dumpable process cannot be ptraced by the same user, read through /proc/<pid>/mem, or dumped
  // by a piped core_pattern handler (systemd-coredump, apport).
  prctl(PR_SET_DUMPABLE, 0, 0, 0, 0);
#endif
  // 0 for both the soft and the hard limit, so neither this process nor a child can raise it back.
  setrlimit(RLIMIT_CORE, &(struct rlimit){0, 0});
}
#endif

// Node's native addon loader needs a registration symbol so process.dlopen() accepts the file.
// The real signature is napi_value (*)(napi_env, napi_value); both are pointers, and this addon exports nothing.
__attribute__((visibility("default"))) void *napi_register_module_v1(void *env, void *exports) {
  (void)env;
  return exports;
}

__attribute__((visibility("default"))) int node_api_module_get_api_version_v1(void) {
  return 8;
}
