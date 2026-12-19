"use client";

import { useRef } from "react";
import { useStore } from "./store";

/** O formulário foi aberto com esta versão, mesmo que a sincronização atualize a loja por trás. */
export function useSaveConfig() {
  const revisions = useStore(s => s.config.revisions);
  const baseline = useRef(revisions);
  const save = useStore(s => s.saveConfig);
  const submit: typeof save = async (key, value) => {
    await save(key, value, baseline.current?.[key] ?? null);
    const next = useStore.getState().config.revisions?.[key];
    if (next) baseline.current = { ...baseline.current, [key]: next };
  };
  return submit;
}
