#include "FirmLoop.h"

static bool fanOn = false;

void user_setup() {
  fl::setBool("fan", false);
}

void user_tick(uint32_t now_ms) {
  float t = fl::readFloat("temp");
  if (!fanOn && t > 28.0f) fanOn = true;
  else if (fanOn && t < 27.5f) fanOn = false;
  fl::setBool("fan", fanOn);

  char line[22] = "";
  snprintf(line, sizeof line, "Temp: %.1fC", t);
  fl::displayLine(0, line);
}
