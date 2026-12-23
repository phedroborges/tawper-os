import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const mem = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return mem.size;
    },
    clear() {
      mem.clear();
    },
    getItem(k: string) {
      return mem.get(k) ?? null;
    },
    key(i: number) {
      return [...mem.keys()][i] ?? null;
    },
    removeItem(k: string) {
      mem.delete(k);
    },
    setItem(k: string, v: string) {
      mem.set(k, v);
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
});

import { resetClientSessionCache, useStore } from "./store";

describe("resetClientSessionCache", () => {
  it("limpa dados do CRM e notificações em memória ao trocar de conta", () => {
    useStore.getState().hydrateCrm({
      companies: [
        {
          id: "c-gestora",
          codigo: "TW-001",
          nome: "Usina Confidencial",
          razaoSocial: "Usina Confidencial Ltda",
          status: "ativa",
          ownerId: "u-1",
          origem: "manual",
          urgencia: "Média",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:00:00Z",
        },
      ],
      notifications: [
        {
          id: "n-1",
          userId: "u-1",
          at: "2026-12-01T00:00:00Z",
          titulo: "Cobrança",
          texto: "Texto restrito",
          lida: false,
          tipo: "cobranca",
        },
      ],
    });
    useStore.getState().login("u-gestora");

    expect(useStore.getState().companies).toHaveLength(1);
    expect(useStore.getState().notifications).toHaveLength(1);
    expect(useStore.getState().currentUserId).toBe("u-gestora");

    resetClientSessionCache();

    expect(useStore.getState().companies).toEqual([]);
    expect(useStore.getState().contacts).toEqual([]);
    expect(useStore.getState().deals).toEqual([]);
    expect(useStore.getState().notifications).toEqual([]);
    expect(useStore.getState().audit).toEqual([]);
    expect(useStore.getState().currentUserId).not.toBe("u-gestora");
  });
});
