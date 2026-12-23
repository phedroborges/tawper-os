import { afterEach, describe, expect, it, vi } from "vitest";
import { askJSON } from "./ai/openai";
import { readMediaText, showMediaText } from "./ai/whatsapp/photo";
import { imageMime } from "./photos";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("fotos do WhatsApp", () => {
  it("reconhece o formato pelos bytes, não pelo que a mensagem declara", () => {
    const pad = (head: number[]) => Buffer.concat([Buffer.from(head), Buffer.alloc(16)]);
    expect(imageMime(pad([0xff, 0xd8, 0xff]))).toBe("image/jpeg");
    expect(imageMime(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(imageMime(Buffer.from("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(imageMime(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });

  it("separa o marcador do que a pessoa escreveu", () => {
    expect(readMediaText("[foto a1b2c3d4] Usina X")).toEqual({ question: "Usina X", code: "a1b2c3d4" });
    expect(readMediaText("liguei na Usina X")).toEqual({ question: "liguei na Usina X" });
    expect(readMediaText("[foto não guardada] Usina X").aviso).toContain("Manda de novo");
    expect(showMediaText("[foto a1b2c3d4]")).toBe("📷 Foto");
    expect(showMediaText("[foto a1b2c3d4] Usina X")).toBe("📷 Usina X");
  });

  it("manda a imagem ao modelo sem contar no limite de texto", async () => {
    vi.stubEnv("TAWPER_MULTI_AGENT_ENABLED", "true");
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "teste");
    const call = vi.fn(async (...args: [string, RequestInit]) => (void args, Response.json({ choices: [{ message: { content: '{"descricao":"ok"}' } }] })));
    vi.stubGlobal("fetch", call);
    const base64 = "A".repeat(600_000);
    expect(await askJSON({ system: "s", user: "Descreva", image: { mime: "image/png", base64 } })).toEqual({ descricao: "ok" });
    const sent = JSON.parse(String(call.mock.calls[0][1].body)) as { messages: { content: unknown }[] };
    expect(sent.messages.at(-1)?.content).toEqual([{ type: "text", text: "Descreva" }, { type: "image_url", image_url: { url: `data:image/png;base64,${base64}` } }]);
  });
});
