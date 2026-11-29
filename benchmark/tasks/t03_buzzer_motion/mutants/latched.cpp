#include "FirmLoop.h"

static bool seen = false;

void user_setup() {
  fl::setBool("buzzer", false);
}

void user_tick(uint32_t now_ms) {
  if (fl::readBool("motion")) seen = true;
  fl::setBool("buzzer", seen);
}
