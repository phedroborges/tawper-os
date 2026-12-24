"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Send } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useMemo, useState } from "react";
import { CompanyLink, UserAvatar } from "@/components/crm/crm";
import { Badge, Button, Card, Checkbox, Empty, LinkButton, PageHeader } from "@/components/ui/primitives";
import { InfoTip } from "@/components/ui/InfoTip";
import type { MetricaId } from "@/lib/metricas";
import { isAdmin, isManager } from "@/lib/constants";
import { useNow } from "@/lib/hooks";
import { reportError, useCurrentUser, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";
import { weeklyReport, weekLabel, weekOf, weekTotals, type WeekStatus } from "@/lib/weekly-report";

const TONE: Record<WeekStatus, "green" | "navy" | "red"> = { bateu: "green", "no ritmo": "navy", abaixo: "red" };
const MAX_BACK = 52;

function RelatorioSemanal() {
  const user = useCurrentUser();
  const now = useNow();
  const toast = useUI((u) => u.toast);
  const users = useStore((s) => s.users);
  const companies = useStore((s) => s.companies);
  const activities = useStore((s) => s.activities);
  const interactions = useStore((s) => s.interactions);
  const config = useStore((s) => s.config);
  const saveConfig = useStore((s) => s.saveConfig);
  const asked = Number(useSearchParams().get("volta") ?? 0);
  const [back, setBack] = useState(Number.isInteger(asked) && asked >= 0 && asked <= MAX_BACK ? asked : 0);
  const [openId, setOpenId] = useState("");
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const manager = isManager(user);
  const week = useMemo(() => weekOf(now, back), [now, back]);
  const rows = useMemo(() => weeklyReport({ users, companies, activities, interactions, config }, user, week, now), [users, companies, activities, interactions, config, user, week, now]);
  const t = useMemo(() => weekTotals(rows), [rows]);

  const sendToMe = async () => {
    setSending(true);
    try {
      const res = await fetch("/api/admin/relatorio-semanal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ volta: back }) });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || "Falha ao enviar o relatório.");
      toast("Relatório enviado para o seu WhatsApp", { tone: "ok", sub: `Semana de ${weekLabel(week)}` });
    } catch (e) {
      toast("Não foi possível enviar", { tone: "warn", sub: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  };

  const toggle = async (v: boolean) => {
    setSaving(true);
    try {
      await saveConfig("weeklyReportEnabled", v);
      toast(v ? "Envio de segunda ligado" : "Envio de segunda desligado", { tone: v ? "ok" : "info" });
    } catch (e) {
      reportError(e, "Não foi possível salvar");
    } finally {
      setSaving(false);
    }
  };

  const tiles: [string, string, string, MetricaId][] = [
    ["Registros", `${t.registros} de ${t.meta}`, "meta da semana", "sem_registros"],
    ["Visitas", String(t.visitas), "registradas", "sem_visitas"],
    ["Ligações", String(t.ligacoes), "registradas", "sem_visitas"],
    ["Tarefas atrasadas", String(t.atrasadas), "abertas até hoje", "sem_atrasadas"],
    ["Clientes sem registro", `${t.semRegistro} de ${t.carteira}`, "clientes ativos", "sem_sem_registro"],
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Relatório semanal"
        subtitle={manager ? "O que cada vendedor registrou, de segunda a domingo." : "O que você registrou, de segunda a domingo."}
        actions={
          <>
            <LinkButton href="/metas" size="sm" variant="ghost">Metas</LinkButton>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="outline" aria-label="Semana anterior" disabled={back >= MAX_BACK} onClick={() => setBack(back + 1)}><ChevronLeft size={15} /></Button>
              <span className="min-w-[128px] text-center text-[13px] font-medium text-ink" aria-live="polite">
                {weekLabel(week)}
                <span className="block text-[11px] font-normal text-muted">{back === 0 ? "esta semana" : back === 1 ? "semana passada" : `${back} semanas atrás`}</span>
              </span>
              <Button size="sm" variant="outline" aria-label="Próxima semana" disabled={back === 0} onClick={() => setBack(back - 1)}><ChevronRight size={15} /></Button>
            </div>
            {manager && (
              <Button size="sm" variant="outline" disabled={sending || !rows.length} onClick={() => void sendToMe()}>
                <Send size={14} /> {sending ? "Enviando…" : "Enviar para o meu WhatsApp"}
              </Button>
            )}
          </>
        }
      />

      <Card>
        <dl className="grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-5">
          {tiles.map(([label, value, sub, info]) => (
            <div key={label} className="bg-white px-4 py-3 first:col-span-2 sm:first:col-span-1">
              <dt className="flex items-center gap-1.5 text-[12px] text-muted">{label} <InfoTip id={info} /></dt>
              <dd className="mt-0.5 text-[20px] leading-tight font-semibold text-ink tabular-nums">{value}</dd>
              <dd className="text-[11.5px] text-muted">{sub}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="overflow-x-auto">
        {!rows.length ? (
          <Empty title="Sem linha para mostrar" text={manager ? "Ainda não há vendedor na equipe." : "O relatório mostra quem tem meta de venda."} />
        ) : (
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] tracking-wide text-muted uppercase">
                <th className="px-4 py-2.5 font-medium">Vendedor</th>
                <th className="px-3 py-2.5 font-medium"><span className="inline-flex items-center gap-1">Registros <InfoTip id="sem_registros" /></span></th>
                <th className="px-3 py-2.5 text-right font-medium">Visitas</th>
                <th className="px-3 py-2.5 text-right font-medium">Ligações</th>
                <th className="px-3 py-2.5 text-right font-medium"><span className="inline-flex items-center gap-1">Clientes <InfoTip id="sem_clientes" /></span></th>
                <th className="px-3 py-2.5 text-right font-medium">Tarefas feitas</th>
                <th className="px-3 py-2.5 text-right font-medium">Atrasadas</th>
                <th className="px-4 py-2.5 text-right font-medium">Sem registro</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isOpen = openId === r.user.id;
                return (
                  <Fragment key={r.user.id}>
                    <tr className="border-b border-line/70">
                      <td className="px-4 py-2.5">
                        <span className="flex items-center gap-2.5 font-medium text-ink"><UserAvatar userId={r.user.id} size={28} /> {r.user.short}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="mr-2 font-semibold text-ink tabular-nums">{r.registros} de {r.meta}</span>
                        <Badge tone={TONE[r.situacao]}>{r.situacao}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.visitas}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.ligacoes}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.clientes}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.tarefasFeitas}</td>
                      <td className={cn("px-3 py-2.5 text-right tabular-nums", r.atrasadas > 0 && "font-semibold text-brand")}>{r.atrasadas}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button type="button" disabled={!r.semRegistro.length} aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? "" : r.user.id)} className="inline-flex items-center gap-1 tabular-nums enabled:font-medium enabled:text-navy-3 enabled:hover:underline">
                          {r.semRegistro.length} de {r.carteira}
                          {r.semRegistro.length > 0 && <ChevronDown size={13} className={cn("transition-transform", isOpen && "rotate-180")} />}
                        </button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-line/70 bg-soft/50">
                        <td colSpan={8} className="px-4 py-3">
                          <p className="mb-2 text-[12px] text-muted">Clientes ativos de {r.user.short} em que ninguém registrou nada nesta semana:</p>
                          <ul className="grid max-h-72 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                            {r.semRegistro.map((c) => <li key={c.id} className="min-w-0 truncate"><CompanyLink company={c} /></li>)}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <p className="text-[12px] text-muted">
        Registro é uma atividade concluída ou um relato no histórico do cliente, como na tela Metas. A meta da semana sai da meta de registros configurada. Cliente em espera não entra em “sem registro”.
      </p>

      {manager && (
        <Card className="p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold text-ink">Envio automático aos gestores</span>
            <Badge tone={config.weeklyReportEnabled ? "green" : "amber"}>{config.weeklyReportEnabled ? "ligado" : "desligado"}</Badge>
          </div>
          {isAdmin(user) ? (
            <Checkbox checked={config.weeklyReportEnabled} disabled={saving} onChange={(v) => void toggle(v)} label="Enviar toda segunda, entre 8h e 10h, o relatório da semana passada" sub="Uma mensagem por gestor, no WhatsApp dele. Os vendedores não recebem." />
          ) : (
            <p className="text-[12.5px] text-muted">Só o administrador liga ou desliga este envio.</p>
          )}
        </Card>
      )}
    </div>
  );
}

export default function RelatorioSemanalPage() {
  return (
    <Suspense>
      <RelatorioSemanal />
    </Suspense>
  );
}
