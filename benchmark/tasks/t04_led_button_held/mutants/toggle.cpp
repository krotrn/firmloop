#include "FirmLoop.h"

static bool on = false;
static bool prev = false;

void user_setup() {
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  bool b = fl::readBool("button");
  if (b && !prev) on = !on;
  prev = b;
  fl::setBool("led", on);
}
