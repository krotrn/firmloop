#include "FirmLoop.h"

static bool ledOn = false;
static bool wasDown = false;

void user_setup() {
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  bool down = fl::readBool("button");
  if (down && !wasDown) ledOn = !ledOn;
  wasDown = down;
  fl::setBool("led", ledOn);
}
