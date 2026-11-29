#include "FirmLoop.h"

void user_setup() {
  fl::setBool("buzzer", false);
}

void user_tick(uint32_t now_ms) {
  fl::setBool("buzzer", fl::readFloat("temp") >= 40.0f);
}
