#include "FirmLoop.h"

static int count = 0;

void user_setup() {
  fl::displayLine(1, "Count: 0");
  fl::setBool("led", false);
  fl::setBool("buzzer", false);
}

void user_tick(uint32_t now_ms) {
  if (fl::readBool("button")) count++;

  char line[22] = "";
  snprintf(line, sizeof line, "Count: %d", count);
  fl::displayLine(1, line);

  bool on = count >= 2;
  fl::setBool("led", on);
  fl::setBool("buzzer", on);
}
