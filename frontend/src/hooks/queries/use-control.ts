"use client";

import { useMutation } from "@tanstack/react-query";

import { controlService } from "@/services/control.service";

export function useControl() {
  return useMutation({
    mutationFn: (text: string) => controlService.send(text),
  });
}
