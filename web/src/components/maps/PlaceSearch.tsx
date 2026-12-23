"use client";

import { MapPin, Search } from "lucide-react";
import { useState } from "react";
import { Button, Input } from "@/components/ui/primitives";
import type { PlaceHit } from "@/lib/place-search";

/** Acha o cliente no mapa pelo nome, sem endereço. A pessoa escolhe na lista e confere o pino. */
export function PlaceSearch({ nome, cidade, uf, onPick }: { nome: string; cidade?: string; uf?: string; onPick: (place: PlaceHit) => void }) {
  /** null = usa o nome do cadastro. */
  const [typed, setTyped] = useState<string | null>(null);
  const [state, setState] = useState<{ loading?: boolean; error?: string; hits?: PlaceHit[] }>({});
  const q = typed ?? nome;
  const onde = [cidade, uf].filter(Boolean).join("/");

  const search = async () => {
    if (q.trim().length < 3) return setState({ error: "Digite pelo menos 3 letras do nome." });
    setState({ loading: true });
    try {
      const res = await fetch("/api/locais", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: q, cidade, uf }) });
      const body = (await res.json().catch(() => ({}))) as { locais?: PlaceHit[]; error?: string };
      if (!res.ok) throw new Error(body.error || "Falha ao procurar o local.");
      setState({ hits: body.locais ?? [] });
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : "Falha ao procurar o local." });
    }
  };

  return (
    <div className="rounded-[8px] border border-line p-3">
      <div className="flex gap-2">
        <Input
          value={q}
          aria-label="Nome do lugar"
          placeholder="Ex.: Fazenda Santa Rita"
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void search();
          }}
        />
        <Button type="button" variant="outline" className="shrink-0" disabled={state.loading} onClick={() => void search()}>
          <Search size={14} /> {state.loading ? "Procurando…" : "Procurar"}
        </Button>
      </div>
      <p className="mt-1.5 text-[12px] text-muted">{onde ? `Procurando em ${onde}.` : "Com a cidade preenchida, a busca acerta mais."}</p>
      <div aria-live="polite">
        {state.error && <p className="mt-2 text-[12.5px] text-brand">{state.error}</p>}
        {state.hits?.length === 0 && <p className="mt-2 text-[12.5px] text-amber-700">Nenhum lugar com esse nome no mapa. Tente outro nome, a cidade, ou marque o ponto no mapa.</p>}
      </div>
      {Boolean(state.hits?.length) && (
        <ul className="mt-2 divide-y divide-line rounded-[6px] border border-line">
          {state.hits!.map((h) => (
            <li key={`${h.lat},${h.lng}`}>
              <button type="button" onClick={() => { onPick(h); setState({}); }} className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-soft">
                <MapPin size={14} className="mt-0.5 shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-ink">{h.nome}</span>
                  <span className="block text-[12px] text-muted">{h.endereco || [h.cidade, h.uf].filter(Boolean).join("/")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
