#include "FirmLoop.h"

static bool ledOn = false;

void user_setup() {
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  if (fl::readBool("button")) ledOn = !ledOn;
  fl::setBool("led", ledOn);
}
