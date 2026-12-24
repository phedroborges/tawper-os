"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { UserAvatar } from "@/components/crm/crm";
import { Avatar } from "@/components/ui/primitives";
import { InfoCorner } from "@/components/ui/InfoTip";
import type { MetricaId } from "@/lib/metricas";
import type { InterventionLevel } from "@/lib/ia-sessions";
import { cn } from "@/lib/utils";

export type MainTab = "conversas" | "equipe" | "registros" | "acesso" | "treinamento";
export type FilterTab =
  | "todos"
  | "alerta_ia"
  | "aguardando_vendedor"
  | "auto_corrigido"
  | "alinhado";

export interface RuleFormState {
  rule: string;
  beforeQuestion: string;
  beforeError: string;
  afterResolution: string;
}

export const EMPTY_RULE: RuleFormState = {
  rule: "",
  beforeQuestion: "",
  beforeError: "",
  afterResolution: "",
};

export const STATUS_BADGE: Record<
  InterventionLevel,
  { label: string; tone: "green" | "amber" | "red" | "ai" }
> = {
  normal: { label: "Alinhado", tone: "green" },
  revisado: { label: "Revisado", tone: "ai" },
  atencao: { label: "Aguardando vendedor", tone: "amber" },
  intervencao: { label: "Requer atenção (IA)", tone: "red" },
};

export const TOOL_LABELS: Record<string, string> = {
  buscar_cliente: "Busca de cliente",
  buscar_empresas: "Busca de cliente",
  consultar_crm: "Consulta ao CRM",
  detalhar_empresa: "Leitura de ficha",
  listar_minhas_tarefas: "Consulta de tarefas",
  resumo_carteira: "Resumo da carteira",
  buscar_historico_empresa: "Histórico do cliente",
  consultar_mensagens_whatsapp: "Leitura WhatsApp",
  registrar_atividade: "Atividade registrada",
  registrar_interacao: "Interação registrada",
  criar_tarefa: "Tarefa agendada",
  reagendar_tarefa: "Tarefa reagendada",
  concluir_tarefa: "Tarefa concluída",
  mover_etapa: "Etapa avançada",
  mover_etapa_empresa: "Etapa avançada",
  atualizar_proximo_passo: "Próximo passo atualizado",
  adicionar_nota_empresa: "Nota adicionada",
  atualizar_cliente: "Ficha atualizada",
  atualizar_dados_tecnicos: "Dados técnicos atualizados",
  criar_proposta: "Proposta criada",
  registrar_proposta: "Proposta registrada",
  atualizar_proposta: "Proposta atualizada",
  ganhar_negocio: "Negócio ganho",
  perder_negocio: "Negócio perdido",
};

export function formatLatency(ms: number) {
  if (!ms || ms <= 0) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1).replace(".", ",")}s`;
}

export function formatPct(value: number | null | undefined) {
  return value == null ? "—" : `${value}%`;
}

export function formatClock(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function formatPhone(raw: string) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("55")) {
    return `(${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith("55")) {
    return `(${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  return raw || "—";
}

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

/** Avatar da pessoa da equipe; sem perfil no sistema, só as iniciais. */
export function SellerAvatar({ userId, name, size }: { userId?: string; name: string; size: number }) {
  return userId ? <UserAvatar userId={userId} size={size} /> : <Avatar name={name} initials={initialsOf(name)} size={size} />;
}

export function SessionAlert({
  tone,
  icon: Icon,
  title,
  children,
}: {
  tone: string;
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex items-start gap-2 rounded-[6px] px-3 py-2 text-[12.5px]", tone)}>
      <Icon size={15} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <span className="font-semibold">{title} </span>
        <span>{children}</span>
      </div>
    </div>
  );
}

/** Cartão do pulso: número, complemento e rodapé; o toque filtra a lista. */
export function PulseCard({
  active,
  onClick,
  label,
  icon,
  value,
  valueClass = "text-ink",
  aside,
  info,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: ReactNode;
  value: ReactNode;
  valueClass?: string;
  aside: ReactNode;
  info: MetricaId;
  children: ReactNode;
}) {
  return (
    <InfoCorner id={info} className="top-auto! bottom-3!">
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "rounded-[8px] border bg-white p-3.5 text-left transition hover:border-navy/40",
          active ? "border-navy ring-1 ring-navy/20" : "border-line",
        )}
      >
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted">
          <span>{label}</span>
          {icon}
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className={cn("text-[24px] font-bold leading-none tabular-nums", valueClass)}>{value}</span>
          <span className="text-[12px] text-muted">{aside}</span>
        </div>
        <div className="mt-1 pr-5 text-[11.5px] text-muted">{children}</div>
      </button>
    </InfoCorner>
  );
}
