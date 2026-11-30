#include "FirmLoop.h"

static int count = 0;
static bool wasDown = false;

void user_setup() {
  fl::displayLine(0, "Presses: 0");
}

void user_tick(uint32_t now_ms) {
  bool down = fl::readBool("button");
  if (down && !wasDown) {
    if (count >= 3) count = 0;
    else count++;
  }
  wasDown = down;

  char line[22] = "";
  snprintf(line, sizeof line, "Presses: %d", count);
  fl::displayLine(0, line);
}
