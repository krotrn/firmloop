#include "FirmLoop.h"

void user_setup() {
  fl::setBool("fan", false);
}

void user_tick(uint32_t now_ms) {
  float t = fl::readFloat("temp");
  fl::setBool("fan", t > 30.0f);

  char line[22] = "";
  snprintf(line, sizeof line, "Temp: %.1fC", t);
  fl::displayLine(0, line);
}
