#include "FirmLoop.h"

static bool on = false;

void user_setup() {
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  float v = fl::readFloat("temp");
  if (!on && v <= 18.0f) on = true;
  else if (on && v > 18.5f) on = false;
  fl::setBool("led", on);
}
