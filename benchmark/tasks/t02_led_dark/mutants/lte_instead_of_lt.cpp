#include "FirmLoop.h"

static bool on = false;

void user_setup() {
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  int v = fl::readInt("light");
  if (!on && v <= 500) on = true;
  else if (on && v > 600) on = false;
  fl::setBool("led", on);
}
