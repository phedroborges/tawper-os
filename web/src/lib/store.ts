"use client";

// Store do cliente e fachada pública de compatibilidade.
// Implementação modularizada em `./store-modules/*` (SM-2026-12-23-005).

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { applyStageRules } from "./config";
import { getStage } from "./constants";
import { DATA_VERSION } from "./seed";
import { freshState, memoryStorage } from "./store-modules/helpers";
import { createCommercialActions } from "./store-modules/slices-commercial";
import { createCoreActions } from "./store-modules/slices-core";
import { bindStore } from "./store-modules/sync";
import { DEFAULT_USER_ID, STORAGE_KEY, USE_SUPABASE, type AppState } from "./store-modules/types";
import { useUI } from "./ui-store";

export { DEFAULT_USER_ID, STORAGE_KEY, type ActivityDraft, type AppState, type NewCompanyInput } from "./store-modules/types";
export { goToLogin, reportError } from "./store-modules/helpers";
export {
  adoptConfig,
  deleteSalesRoute,
  refreshCrm,
  rememberSnapshotEtag,
  resetClientSessionCache,
  runWithoutAutoAdvance,
  saveCompanyCadastro,
  saveSalesRoute,
  setActorAliases,
  syncCrmIfChanged,
} from "./store-modules/sync";

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...freshState(),
      ...createCoreActions(set, get),
      ...createCommercialActions(set, get),
    }),
    {
      name: STORAGE_KEY,
      version: DATA_VERSION,
      storage: createJSONStorage(() => (USE_SUPABASE ? memoryStorage : localStorage)),
      partialize: (s) => {
        const out: Record<string, unknown> = {};
        Object.entries(s).forEach(([k, v]) => {
          if (typeof v !== "function") out[k] = v;
        });
        return out as unknown as AppState;
      },
      migrate: () => freshState() as unknown as AppState,
      onRehydrateStorage: () => (state) => {
        if (state?.config) applyStageRules(state.config.stageRules);
      },
    },
  ),
);

bindStore({
  getState: () => useStore.getState(),
  setState: (partial) => useStore.setState(partial),
});

/** Voltar etapa não existe: só o aviso, sem abrir tela nenhuma. */
export function warnNoBack(dealId: string) {
  const s = useStore.getState();
  const deal = s.deals.find((d) => d.id === dealId);
  const company = deal && s.companies.find((c) => c.id === deal.companyId);
  const etapa = deal ? getStage(deal.funnel, deal.stageId).nome : "esta etapa";
  useUI.getState().toast(`Você já chegou em ${etapa} com ${company?.nome ?? "este cliente"}`, {
    tone: "warn",
    sub: "Não é possível voltar etapas. Só um cliente perdido e reaberto recomeça, em Qualificação.",
  });
}

export function useCurrentUser() {
  return useStore((s) => s.users.find((u) => u.id === (s.currentUserId ?? DEFAULT_USER_ID)) ?? s.users[0]);
}
