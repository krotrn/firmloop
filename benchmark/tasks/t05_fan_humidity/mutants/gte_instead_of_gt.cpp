#include "FirmLoop.h"

static bool on = false;

void user_setup() {
  fl::setBool("fan", false);
}

void user_tick(uint32_t now_ms) {
  float v = fl::readFloat("humidity");
  if (!on && v >= 70.0f) on = true;
  else if (on && v < 68.0f) on = false;
  fl::setBool("fan", on);
}
