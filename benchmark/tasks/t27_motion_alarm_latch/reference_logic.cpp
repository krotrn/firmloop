#include "FirmLoop.h"

static bool alarm = false;
static bool wasDown = false;

void user_setup() {
  fl::setBool("buzzer", false);
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  bool down = fl::readBool("button");
  if (down && !wasDown) alarm = false;
  wasDown = down;
  if (fl::readBool("motion")) alarm = true;
  fl::setBool("buzzer", alarm);
  fl::setBool("led", alarm);
}
