import { expect, it } from "vitest";
import { withAuditActor, auditHeaders } from "./audit-context";

it("isola usuários concorrentes sem herdar cabeçalho de entrada nem atribuir leituras", async () => {
  const header = "x-tawper-actor";
  const read = (method: string) => auditHeaders(method, { [header]: "ignorar" }).get(header);
  const results = await Promise.all(["a", "b"].map(id => withAuditActor(id, async () => {
    await Promise.resolve();
    expect(read("GET")).toBeNull();
    return read("PATCH");
  })));
  expect(results).toEqual(["a", "b"]);
  expect(read("POST")).toBeNull();
});
