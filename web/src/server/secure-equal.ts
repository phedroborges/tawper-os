import "server-only";

import { timingSafeEqual } from "node:crypto";

/** Compara segredos em tempo constante. */
export function secureEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
