"use client";

import { AlertTriangle, BellRing, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, Checkbox, PageHeader, Select } from "@/components/ui/primitives";
import { formatWhatsApp } from "@/lib/br-ids";
import { isAdmin, isManager } from "@/lib/constants";
import { useNow } from "@/lib/hooks";
import { buildReminder } from "@/lib/reminder-text";
import { cadastroOfCompany, companiesWithPhone } from "@/lib/selectors";
import { reportError, useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";

type Preview = { userId: string; nome: string; phone: string | null; recebe: boolean; motivo?: string; texto: string | null };

async function fetchPreviews(): Promise<{ enabled: boolean; previews: Preview[] }> {
  const res = await fetch("/api/admin/lembretes", { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as { enabled: boolean; previews: Preview[]; error?: string };
  if (!res.ok) throw new Error(body.error || "Falha ao montar a prévia.");
  return body;
}

function Bubble({ text }: { text: string }) {
  // Mostra o *negrito* como o WhatsApp mostra.
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <pre className="max-w-md rounded-[10px] border border-ok/20 bg-[#e7f6e1] px-3.5 py-3 font-sans text-[13px] leading-relaxed whitespace-pre-wrap text-[#111b21] dark:bg-[#134d37] dark:text-[#e9edef]">
      {parts.map((p, i) => (p.startsWith("*") && p.endsWith("*") ? <b key={i}>{p.slice(1, -1)}</b> : <span key={i}>{p}</span>))}
    </pre>
  );
}

/** Lembrete diário pelo WhatsApp: chave geral (admin), opção de cada pessoa e prévia da mensagem. */
export default function LembretesPage() {
  const user = useCurrentUser();
  const now = useNow();
  const toast = useUI((s) => s.toast);
  const s = useStore();
  const enabledForMe = !s.config.remindersOff.includes(user.id);
  const generalOn = s.config.remindersEnabled;
  const admin = isAdmin(user);
  const manager = isManager(user);
  const [previews, setPreviews] = useState<Preview[] | null>(null);
  const [who, setWho] = useState(user.id);
  const [sending, setSending] = useState(false);
  const [savingSwitch, setSavingSwitch] = useState(false);

  useEffect(() => {
    if (!manager) return;
    let alive = true;
    fetchPreviews()
      .then((x) => alive && setPreviews(x.previews))
      .catch(() => alive && setPreviews(null));
    return () => {
      alive = false;
    };
  }, [manager]);

  // Prévia local (sem servidor) para quem não é gestor: a própria mensagem.
  const mine = useMemo(() => {
    const withPhone = companiesWithPhone(s);
    const carteira = s.companies.filter((c) => c.ownerId === user.id && (c.status === "ativa" || c.status === "espera"));
    return buildReminder({
      nome: user.short,
      ownerId: user.id,
      activities: s.activities,
      companyName: (id) => s.companies.find((c) => c.id === id)?.nome ?? "cliente",
      now,
      cadastrosIncompletos: carteira.filter((c) => !cadastroOfCompany(s, c, withPhone).complete).length,
    });
  }, [s, user, now]);
  const shown = manager && previews ? previews.find((p) => p.userId === who)?.texto ?? null : mine;
  const recebem = previews?.filter((p) => p.recebe && p.texto).length ?? 0;

  const toggleGeneral = async (v: boolean) => {
    setSavingSwitch(true);
    try {
      await s.saveConfig("remindersEnabled", v);
      toast(v ? "Envio automático ligado" : "Envio automático desligado", { tone: v ? "ok" : "info", sub: v ? "De segunda a sexta, a partir das 7h30." : "Ninguém recebe o lembrete até ligar de novo." });
    } catch (e) {
      reportError(e, "Não foi possível salvar");
    } finally {
      setSavingSwitch(false);
    }
  };

  const sendTest = async () => {
    setSending(true);
    try {
      const res = await fetch("/api/admin/lembretes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: who }) });
      const body = (await res.json().catch(() => ({}))) as { error?: string; nome?: string };
      if (!res.ok) throw new Error(body.error || "Falha ao enviar o teste.");
      toast("Teste enviado para o seu WhatsApp", { tone: "ok", sub: `Mensagem de hoje de ${body.nome}` });
    } catch (e) {
      toast("Não foi possível enviar o teste", { tone: "warn", sub: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Lembretes" subtitle="De segunda a sexta, às 7h30, cada vendedor recebe no WhatsApp um resumo curto: até 3 tarefas de hoje, até 3 atrasadas, os cadastros que faltam e o link do Meu dia." />

      {manager && (
        <Card className={generalOn ? "mb-5 border-ok/40 p-4" : "mb-5 border-amber-300 p-4"}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold text-ink">Envio automático para a equipe</span>
            <Badge tone={generalOn ? "green" : "amber"}>{generalOn ? "ligado" : "desligado"}</Badge>
          </div>
          {admin ? (
            <Checkbox checked={generalOn} onChange={(v) => !savingSwitch && void toggleGeneral(v)} label="Enviar o lembrete diário pelo número do agente" sub={previews ? `Hoje receberiam ${recebem} pessoa(s), com 20 a 40 segundos entre uma e outra.` : "Uma mensagem por pessoa, com intervalo entre os envios."} />
          ) : (
            <p className="text-[12.5px] text-muted">Só o administrador liga ou desliga o envio automático.</p>
          )}
          <div className="mt-3 flex items-start gap-2 rounded-[6px] bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            Muitas mensagens iguais saindo do mesmo número podem fazer o WhatsApp bloquear o número do agente. Teste antes com &quot;Enviar teste para mim&quot; e ligue quando a equipe estiver pronta.
          </div>
        </Card>
      )}

      <Card className="mb-5 p-4">
        <Checkbox
          checked={enabledForMe}
          onChange={(v) => {
            s.setReminder(v)
              .then(() => toast(v ? "Lembrete ligado" : "Lembrete desligado", { tone: "info" }))
              .catch((e) => reportError(e, "Não foi possível salvar"));
          }}
          label="Receber o lembrete diário no meu WhatsApp"
          sub={user.phone ? `Vai para ${formatWhatsApp(user.phone)}. Em dia sem nada a lembrar não chega mensagem.` : "Cadastre seu WhatsApp em Minha conta para receber."}
        />
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 text-[13.5px] font-medium text-ink">
          <BellRing size={15} className="text-muted" /> Como ficaria a mensagem de hoje
          {manager && previews && (
            <Select value={who} onChange={(e) => setWho(e.target.value)} className="ml-auto h-8 w-auto text-[12.5px]" aria-label="De quem">
              {previews.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.nome}
                  {p.motivo ? ` (${p.motivo})` : !p.texto ? " (nada hoje)" : ""}
                </option>
              ))}
            </Select>
          )}
        </div>
        <div className="space-y-3 p-4">
          {shown ? <Bubble text={shown} /> : <p className="text-[13px] text-muted">Nada a lembrar hoje: não chegaria mensagem.</p>}
          {manager && (
            <Button size="sm" variant="outline" onClick={() => void sendTest()} disabled={sending || !shown}>
              <Send size={14} /> {sending ? "Enviando…" : "Enviar teste para mim"}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
