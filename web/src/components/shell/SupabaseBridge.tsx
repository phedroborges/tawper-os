"use client";

import { useEffect } from "react";
import type { AppConfig } from "@/lib/config";
import { adoptConfig, goToLogin, rememberSnapshotEtag, resetClientSessionCache, setActorAliases, syncCrmIfChanged, useStore } from "@/lib/store";
import type { DemoData } from "@/lib/types";
import { useUI } from "@/lib/ui-store";

type SnapshotBody = {
  health: { ok: boolean; organization?: string; companies?: number; stages?: number; reason?: string; detail?: string };
  snapshot: Pick<DemoData, "companies" | "contacts" | "deals" | "activities" | "users" | "quotes" | "routes"> | null;
  actorMap?: Record<string, string> | null;
  config?: AppConfig;
  sessionUserId?: string;
};

let snapshotRequest: Promise<SnapshotBody> | null = null;

/** Descarta a promessa do snapshot e limpa o estado do cliente ao sair ou trocar de conta. */
export function resetSnapshotCache() {
  snapshotRequest = null;
  resetClientSessionCache();
  useUI.getState().setSessionReady(false);
  useUI.getState().setDbHealth(null);
}

function loadSnapshot(): Promise<SnapshotBody> {
  if (!snapshotRequest) {
    // no-store: o cache do navegador nunca responde por nós (a versão é controlada pelo ETag em refreshCrm).
    snapshotRequest = fetch("/api/crm/snapshot", { cache: "no-store" })
      .then((r) => {
        if (r.status === 401) goToLogin();
        rememberSnapshotEtag(r.headers.get("ETag"));
        return r.json() as Promise<SnapshotBody>;
      })
      .catch((e: unknown) => {
        snapshotRequest = null;
        throw e;
      });
  }
  return snapshotRequest;
}

export function SupabaseBridge() {
  if (typeof window !== "undefined") loadSnapshot();
  const hydrateCrm = useStore((s) => s.hydrateCrm);
  const setDbHealth = useUI((s) => s.setDbHealth);
  const setSessionReady = useUI((s) => s.setSessionReady);

  useEffect(() => {
    let cancelled = false;
    setDbHealth(null);
    loadSnapshot()
      .then((body) => {
        if (cancelled) return;
        if (body.health?.ok) {
          setDbHealth({
            ok: true,
            label: `${body.health.organization} · ${body.health.companies ?? 0} empresas · ${body.health.stages ?? 0} etapas`,
          });
          if (body.actorMap) setActorAliases(body.actorMap);
          const current = useStore.getState().currentUserId;
          // O cookie de sessão manda: sem isso, ao recarregar a tela voltava ao usuário padrão (Murilo).
          const mapped = body.sessionUserId ?? (current && body.actorMap ? body.actorMap[current] : undefined);
          if (mapped && mapped !== current) useStore.setState({ currentUserId: mapped });
          if (body.snapshot) hydrateCrm(body.snapshot);
          if (body.config) adoptConfig(body.config);
          setSessionReady(true);
        } else {
          const reason = body.health?.reason === "missing_schema" ? "schema ainda não aplicado no projeto" : body.health?.detail ?? "falha";
          setDbHealth({ ok: false, label: reason });
          setSessionReady(true);
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setDbHealth({ ok: false, label: e instanceof Error ? e.message : "erro de rede" });
        setSessionReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateCrm, setDbHealth, setSessionReady]);

  return null;
}

/** Mantém a tela igual ao banco: relê ao voltar para a aba e a cada 15 segundos. */
const SYNC_EVERY_MS = 15_000;

export function CrmSync() {
  const setDbHealth = useUI((s) => s.setDbHealth);

  useEffect(() => {
    let stopped = false;
    let failing = false;
    const sync = async () => {
      if (stopped || document.hidden) return;
      try {
        await syncCrmIfChanged();
        if (failing) {
          failing = false;
          setDbHealth({ ok: true, label: "conexão com o banco restabelecida" });
        }
      } catch (e) {
        failing = true;
        setDbHealth({ ok: false, label: `sem conexão com o banco — ${e instanceof Error ? e.message : "erro de rede"}` });
      }
    };
    const timer = window.setInterval(sync, SYNC_EVERY_MS);
    const onVisible = () => {
      if (!document.hidden) void sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [setDbHealth]);

  return null;
}

export function DbStatus() {
  const dbHealth = useUI((s) => s.dbHealth);
  // Com o banco respondendo não há nada a dizer: a faixa só aparece quando há problema.
  if (!dbHealth || dbHealth.ok) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-[12.5px] text-amber-950 md:px-8">
      <span className="font-medium">{"Banco pendente — "}</span>
      {dbHealth.label}
    </div>
  );
}
