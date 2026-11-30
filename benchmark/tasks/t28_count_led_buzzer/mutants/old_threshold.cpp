#include "FirmLoop.h"

static int count = 0;
static bool wasDown = false;

void user_setup() {
  fl::displayLine(1, "Count: 0");
  fl::setBool("led", false);
  fl::setBool("buzzer", false);
}

void user_tick(uint32_t now_ms) {
  bool down = fl::readBool("button");
  if (down && !wasDown) count++;
  wasDown = down;

  char line[22] = "";
  snprintf(line, sizeof line, "Count: %d", count);
  fl::displayLine(1, line);

  bool on = count >= 3;
  fl::setBool("led", on);
  fl::setBool("buzzer", on);
}
