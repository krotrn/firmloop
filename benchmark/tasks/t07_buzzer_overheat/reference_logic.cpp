#include "FirmLoop.h"

static bool on = false;

void user_setup() {
  fl::setBool("buzzer", false);
}

void user_tick(uint32_t now_ms) {
  float v = fl::readFloat("temp");
  if (!on && v >= 40.0f) on = true;
  else if (on && v < 39.5f) on = false;
  fl::setBool("buzzer", on);
}
