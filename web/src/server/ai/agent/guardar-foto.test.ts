import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Photo, User } from "@/lib/types";

const mocks = vi.hoisted(() => ({ link: vi.fn(), scope: vi.fn() }));
vi.mock("./undo", () => ({ linkPhotos: mocks.link }));
vi.mock("@/server/crm", () => ({ invalidateCrmReadCache: vi.fn() }));
vi.mock("./tools/shared", () => ({
  loadScope: mocks.scope,
  companyInScope: (id: string, snapshot: { companies: { id: string; nome: string }[] }, visible: Set<string>) => {
    const company = snapshot.companies.find((item) => item.id === id)!;
    return visible.has(id) ? { company } : { erro: `${company.nome} não está na sua carteira.` };
  },
}));

import { guardarFoto, photosNote } from "./tools/guardar-foto";

const photo = (n: number, extra: Partial<Photo> = {}): Photo => ({ id: `0000000${n}-0000-4000-8000-000000000000`, senderName: "Vitor", caption: "", description: "", sentAt: "2026-12-23T15:00:00Z", createdAt: `2026-12-23T15:0${n}:00Z`, ...extra });
const run = (fotos: Photo[], codes: string[], empresa = "x") => guardarFoto.run({ empresa_id: empresa, fotos: codes }, { actor: { id: "v" } as User, question: "", history: [], consultar: vi.fn(), fotos });

describe("guardar foto na ficha do cliente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.scope.mockResolvedValue({ snapshot: { companies: [{ id: "x", nome: "Usina X" }, { id: "y", nome: "Usina Y" }, { id: "z", nome: "Usina Z", status: "arquivada" }] }, visible: new Set(["x", "z"]) });
  });

  it("guarda com comprovante e desfazer", async () => {
    const out = await run([photo(1, { description: "Mangueira rompida." })], ["00000001"]);
    expect(mocks.link).toHaveBeenCalledWith("v", [photo(1).id], "x");
    expect(out).toMatchObject({ wrote: true, recibo: "✅ Foto guardada na ficha de Usina X: Mangueira rompida.", desfazer: { ops: [{ op: "foto_cliente", id: photo(1).id, companyId: null }] } });
  });

  it("leva junto as fotos do mesmo álbum, mas não uma com legenda própria nem uma antiga", async () => {
    const out = await run([photo(1, { caption: "visita" }), photo(2), photo(3, { caption: "Usina Y" }), photo(9)], ["00000001"]);
    expect(mocks.link).toHaveBeenCalledWith("v", [photo(1).id, photo(2).id], "x");
    expect(out.recibo).toBe("✅ 2 fotos guardadas na ficha de Usina X.");
    expect(out.data).toMatchObject({ ainda_sem_cliente: ["00000003", "00000009"] });
  });

  it("troca de cliente e o desfazer volta para o anterior", async () => {
    const out = await run([photo(1, { companyId: "y" })], ["00000001"]);
    expect(out.desfazer?.ops).toEqual([{ op: "foto_cliente", id: photo(1).id, companyId: "y" }]);
  });

  it("recusa cliente de outra carteira, arquivado e código inventado", async () => {
    for (const [codes, empresa] of [[["00000001"], "y"], [["00000001"], "z"], [["ffffffff"], "x"], [["00000001", "ffffffff"], "x"]] as const) {
      expect((await run([photo(1)], [...codes], empresa)).data).toMatchObject({ ok: false });
    }
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it("a anotação separa o que falta do que já foi guardado", () => {
    expect(photosNote([], () => "")).toBe("");
    const note = photosNote([photo(1, { companyId: "x" }), photo(2, { description: 'Etiqueta "3/4"' })], () => "Usina X", "00000002");
    expect(note.indexOf("SEM CLIENTE")).toBeLessThan(note.indexOf("00000002"));
    expect(note).toContain("00000001, ");
    expect(note).toContain("já guardada em Usina X");
    expect(note).toContain("\\\"3/4\\\"");
  });
});
