#include "FirmLoop.h"

void user_setup() {
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  fl::setBool("led", !fl::readBool("button"));
}
