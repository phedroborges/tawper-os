"use client";

import { useEffect, useMemo, useState } from "react";
import { CompanyLink, TaskRow, UserAvatar } from "@/components/crm/crm";
import { Badge } from "@/components/ui/primitives";
import { InfoTip } from "@/components/ui/InfoTip";
import { formatWhatsApp } from "@/lib/br-ids";
import { dueState, fmtDateTime } from "@/lib/dates";
import { ACTION_LABEL, type AgentRecord } from "@/lib/registros";
import { byDueAsc } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { plainWhatsApp } from "@/lib/whatsapp-format";

const MAX_TASKS = 5;

/** Ficha de quem é da equipe: carteira, tarefas atrasadas e o que a pessoa reportou para a IA. */
export function SellerPanel({ user, peer }: { user: User; peer: string }) {
  const companies = useStore((s) => s.companies);
  const activities = useStore((s) => s.activities);
  const [records, setRecords] = useState<AgentRecord[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(`/api/registros?user=${encodeURIComponent(user.id)}`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { records?: AgentRecord[]; error?: string };
        if (!res.ok) throw new Error(body.error);
        if (alive) setRecords(body.records ?? []);
      })
      .catch((cause: unknown) => alive && setError((cause instanceof Error && cause.message) || "Não foi possível ler os registros."));
    return () => {
      alive = false;
    };
  }, [user.id]);

  const { portfolio, late, today } = useMemo(() => {
    const open = activities.filter((a) => a.ownerId === user.id && a.status === "pendente").sort(byDueAsc);
    return {
      portfolio: companies.filter((c) => c.ownerId === user.id && c.status === "ativa").length,
      late: open.filter((a) => dueState(a.dueAt) === "atrasada"),
      today: open.filter((a) => dueState(a.dueAt) === "hoje").length,
    };
  }, [activities, companies, user.id]);

  return (
    <div className="space-y-2">
      <section className="rounded-[8px] border border-line bg-white p-3">
        <div className="flex items-center gap-2.5">
          <UserAvatar userId={user.id} size={42} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold text-ink">{user.name}</div>
            <div className="truncate text-[12px] text-muted">{user.title || "Equipe Tawper"}</div>
            <div className="text-[12px] text-muted">{formatWhatsApp(peer)}</div>
          </div>
          <Badge tone="navy">Equipe</Badge>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {(
            [
              ["Clientes", portfolio, "text-ink", null],
              ["Atrasadas", late.length, late.length ? "text-brand" : "text-ok", "tarefas_atrasadas"],
              ["Para hoje", today, "text-ink", null],
            ] as const
          ).map(([label, value, tone, info]) => (
            <div key={label} className="flex flex-col-reverse rounded-[6px] bg-soft px-1 py-2">
              <dt className="flex items-center justify-center gap-1 text-[11px] text-muted">{label} {info && <InfoTip id={info} />}</dt>
              <dd className={`text-[18px] leading-tight font-bold tabular-nums ${tone}`}>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="overflow-hidden rounded-[8px] border border-line bg-white">
        <h3 className="label border-b border-line/70 px-3 py-2">Últimos registros pela IA</h3>
        {error ? (
          <p role="alert" className="p-3 text-[12.5px] text-brand">{error}</p>
        ) : !records ? (
          <p className="p-3 text-[12.5px] text-muted">Carregando…</p>
        ) : records.length === 0 ? (
          <p className="p-3 text-[12.5px] text-muted">Nenhum registro ainda.</p>
        ) : (
          <ul>
            {records.map((record) => (
              <li key={record.id} className="border-b border-line/70 px-3 py-2 last:border-b-0">
                <div className="text-[11px] text-muted">{fmtDateTime(record.at)}</div>
                <p className="line-clamp-2 text-[12.5px] text-ink">{plainWhatsApp(record.pergunta)}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {record.gravou.length ? record.gravou.map((action, i) => <Badge key={`${action}-${i}`} tone="green">{ACTION_LABEL[action] ?? action}</Badge>) : <Badge tone="outline">só consulta</Badge>}
                  <CompanyLink company={companies.find((c) => c.id === record.companyId)} className="text-[11.5px]" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {late.length > 0 && (
        <section className="overflow-hidden rounded-[8px] border border-line bg-white">
          <h3 className="label border-b border-line/70 px-3 py-2">Tarefas atrasadas</h3>
          {late.slice(0, MAX_TASKS).map((a) => (
            <TaskRow key={a.id} a={a} compact />
          ))}
          {late.length > MAX_TASKS && <p className="px-4 py-2 text-[11.5px] text-muted">+ {late.length - MAX_TASKS} em Gestão</p>}
        </section>
      )}
    </div>
  );
}
