import { env } from "@/config/env";
import { fetcher } from "@/lib/fetcher";
import type { components } from "@/types/generated/api";

export type ControlOut = components["schemas"]["ControlOut"];

export const controlService = {
  /** Reads a value or switches an output for a while, from one short command. */
  send: (text: string): Promise<ControlOut> =>
    fetcher<ControlOut>(`${env.NEXT_PUBLIC_API_URL}/api/control`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
};
