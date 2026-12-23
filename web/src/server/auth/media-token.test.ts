import { beforeEach, describe, expect, it, vi } from "vitest";
import { mediaToken, validMediaToken } from "./session";

describe("autorização de mídia para a Stevo", () => {
  beforeEach(() => vi.stubEnv("TAWPER_APP_SECRET", "segredo-de-teste"));

  it("abre só o arquivo assinado e só no prazo", () => {
    const token = mediaToken("out-1");
    expect(validMediaToken("out-1", token)).toBe(true);
    expect(validMediaToken("out-2", token)).toBe(false);
    expect(validMediaToken("out-1", mediaToken("out-1", Date.now() - 1))).toBe(false);
    expect(validMediaToken("out-1", null)).toBe(false);
    expect(validMediaToken("out-1", `${Date.now() + 9e9}.${token.split(".")[1]}`)).toBe(false);
  });
});
