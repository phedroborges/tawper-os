import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transcribe: vi.fn(), enqueue: vi.fn(), identity: vi.fn(), visitReply: vi.fn(), savePhoto: vi.fn() }));
vi.mock("@/server/photos", () => ({ savePhoto: mocks.savePhoto }));
vi.mock("@/server/visit-confirmations", () => ({ enqueueVisitReply: mocks.visitReply }));
vi.mock("./audio-transcribe", () => ({ transcribeInboundAudio: mocks.transcribe }));
vi.mock("./store", () => ({ enqueueWhatsAppAgentMessage: mocks.enqueue }));
vi.mock("./config", () => ({ whatsappAgentEnabled: () => true, findWhatsAppAgentIdentity: mocks.identity }));

import { ingestWhatsAppAgentPayload } from "./ingest";

const voice = (base64 = "QUJD".repeat(40)) => ({
  data: { Info: { ID: "a1", Sender: "5517981640028@s.whatsapp.net" }, Message: { audioMessage: { mimetype: "audio/ogg" }, base64 } },
});

describe("entrada de áudio no agente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.identity.mockReturnValue({ phone: "5517981640028", name: "Douglas", role: "gestor" });
    mocks.enqueue.mockResolvedValue({ duplicate: false });
    mocks.visitReply.mockResolvedValue(false);
  });

  it("transcreve e enfileira o texto com o marcador de áudio", async () => {
    mocks.transcribe.mockResolvedValue("cria uma tarefa pra Acme");
    await expect(ingestWhatsAppAgentPayload(voice())).resolves.toEqual({ duplicate: false, queued: true });
    expect(mocks.enqueue).toHaveBeenCalledWith(expect.objectContaining({ eventId: "a1", displayName: "Douglas", text: "[áudio] cria uma tarefa pra Acme" }));
  });

  it("enfileira o aviso de falha quando a IA não consegue ouvir", async () => {
    mocks.transcribe.mockResolvedValue(null);
    await ingestWhatsAppAgentPayload(voice());
    expect(mocks.enqueue).toHaveBeenCalledWith(expect.objectContaining({ text: "[áudio sem transcrição]" }));
  });

  it("não derruba o webhook se a transcrição der erro", async () => {
    mocks.transcribe.mockRejectedValue(new Error("fora do ar"));
    await expect(ingestWhatsAppAgentPayload(voice())).resolves.toEqual({ duplicate: false, queued: true });
    expect(mocks.enqueue).toHaveBeenCalledWith(expect.objectContaining({ text: "[áudio sem transcrição]" }));
  });

  it("não gasta IA com áudio de número não autorizado", async () => {
    mocks.identity.mockReturnValue(null);
    await expect(ingestWhatsAppAgentPayload(voice())).resolves.toEqual({ ignored: "unauthorized_sender" });
    expect(mocks.transcribe).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });
});

describe("entrada de foto e vídeo no agente", () => {
  const id = "a1b2c3d4-0000-4000-8000-000000000001";
  const media = (Message: Record<string, unknown>) => ({ data: { Info: { ID: "f1", Sender: "5517981640028@s.whatsapp.net" }, Message: { ...Message, base64: "QUJD".repeat(40) } } });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.identity.mockReturnValue({ phone: "5517981640028", name: "Douglas", role: "vendedor" });
    mocks.enqueue.mockResolvedValue({ duplicate: false });
    mocks.savePhoto.mockResolvedValue(id);
  });
  const queued = () => mocks.enqueue.mock.calls[0][0].text;

  it("guarda a foto e enfileira o código com a legenda", async () => {
    await ingestWhatsAppAgentPayload(media({ imageMessage: { caption: "Usina X" } }));
    expect(mocks.savePhoto).toHaveBeenCalledWith(expect.objectContaining({ eventId: "f1", senderName: "Douglas", caption: "Usina X" }));
    expect(queued()).toBe("[foto a1b2c3d4] Usina X");
  });

  it("não perde a legenda quando a foto não pôde ser guardada", async () => {
    mocks.savePhoto.mockRejectedValue(new Error("armazenamento fora"));
    await ingestWhatsAppAgentPayload(media({ imageMessage: { caption: "visitei a Usina X" } }));
    expect(queued()).toBe("[foto não guardada] visitei a Usina X");
  });

  it("não guarda vídeo nem foto de quem não é da equipe", async () => {
    await ingestWhatsAppAgentPayload(media({ videoMessage: {} }));
    expect(queued()).toBe("[vídeo não guardado]");
    mocks.identity.mockReturnValue(null);
    await expect(ingestWhatsAppAgentPayload(media({ imageMessage: {} }))).resolves.toEqual({ ignored: "unsupported_event" });
    expect(mocks.savePhoto).not.toHaveBeenCalled();
  });
});
