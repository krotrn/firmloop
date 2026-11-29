#include "FirmLoop.h"

void user_setup() {
  fl::setBool("fan", false);
}

void user_tick(uint32_t now_ms) {
  fl::setBool("fan", !fl::readBool("motion"));
}
