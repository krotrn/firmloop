#include "FirmLoop.h"

void user_setup() {
  fl::setBool("buzzer", false);
  fl::setBool("led", false);
}

void user_tick(uint32_t now_ms) {
  bool m = fl::readBool("motion");
  fl::setBool("buzzer", m);
  fl::setBool("led", m);
}
