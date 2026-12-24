"use client";

import { ShieldCheck } from "lucide-react";
import { WhatsAppText } from "@/components/chat/WhatsAppText";
import { Badge, Button, Card, CardHeader, Empty, Select } from "@/components/ui/primitives";
import { ROLE_LABEL } from "@/lib/constants";
import { fmtAgo } from "@/lib/dates";
import type { AllowlistMember, ExternalCallerBlock } from "@/lib/ia-sessions";
import type { User } from "@/lib/types";
import { showMediaText } from "@/server/ai/whatsapp/photo";
import { SellerAvatar, formatClock, formatPhone } from "./shared";

interface AccessAndExternalTabProps {
  allowlist: AllowlistMember[];
  externalCallers: ExternalCallerBlock[];
  users: User[];
  canAuthorize: boolean;
  authorizingPeer: string | null;
  selectedProfileForCaller: string;
  onStartAuthorize: (peer: string) => void;
  onCancelAuthorize: () => void;
  onSelectProfile: (profileId: string) => void;
  onConfirmAuthorize: (caller: ExternalCallerBlock) => void;
}

export function AccessAndExternalTab({
  allowlist,
  externalCallers,
  users,
  canAuthorize,
  authorizingPeer,
  selectedProfileForCaller,
  onStartAuthorize,
  onCancelAuthorize,
  onSelectProfile,
  onConfirmAuthorize,
}: AccessAndExternalTabProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Equipe Autorizada */}
      <Card className="lg:col-span-6">
        <CardHeader
          kicker="Quem pode registrar e consultar o CRM pelo WhatsApp"
          title={`Equipe na Lista de Acesso (${allowlist.length})`}
          action={<Badge tone="green">Ativa</Badge>}
        />
        <div className="divide-y divide-line border-t border-line">
          {allowlist.map((member, idx) => {
            const matchedUser = users.find(
              (u) =>
                u.id === member.profileId ||
                u.name.toLowerCase() === member.name.toLowerCase(),
            );
            return (
              <div
                key={member.profileId ?? `${member.phone}-${idx}`}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-soft/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <SellerAvatar userId={matchedUser?.id} name={member.name} size={32} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-ink">
                        {member.name}
                      </span>
                      <Badge tone="neutral">{member.role}</Badge>
                    </div>
                    <div className="text-[12px] text-muted">
                      WhatsApp: <b className="font-medium text-ink">{formatPhone(member.phone)}</b>
                    </div>
                  </div>
                </div>

                <Badge tone="green">Autorizado</Badge>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Outros Contatos Fora da Lista */}
      <Card className="lg:col-span-6">
        <CardHeader
          kicker="Números fora da lista que enviaram mensagem ao WhatsApp da IA"
          title={`Outros Contatos Bloqueados (${externalCallers.length})`}
          action={<Badge tone="amber">{externalCallers.length} retido(s)</Badge>}
        />
        <div className="divide-y divide-line border-t border-line">
          {externalCallers.length === 0 ? (
            <Empty
              icon={<ShieldCheck size={20} />}
              title="Nenhum contato externo"
              text="Apenas números autorizados da equipe chamaram o WhatsApp recentemente."
            />
          ) : (
            externalCallers.map((caller) => (
              <div key={caller.peer} className="space-y-2.5 px-4 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-ink">
                        {caller.contactName}
                      </span>
                      <Badge tone="outline">{formatPhone(caller.peer)}</Badge>
                      {caller.matchedCompanyName ? (
                        <Badge tone="ai">Cliente: {caller.matchedCompanyName}</Badge>
                      ) : (
                        <Badge tone="amber">Fora da lista</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">
                      A IA não executou ferramentas do CRM para este número.
                    </p>
                  </div>
                  <span className="text-[12px] text-muted">
                    {fmtAgo(caller.lastMessageAt)}
                  </span>
                </div>

                <div className="space-y-1 rounded-[6px] border border-line bg-soft/50 px-3 py-2 text-[12.5px] text-ink">
                  {caller.messages.map((m) => (
                    <div key={m.id}>
                      <span className="text-[11px] font-medium text-muted">
                        [{formatClock(m.at)}]{" "}
                      </span>
                      <WhatsAppText text={showMediaText(m.body)} />
                    </div>
                  ))}
                </div>

                <div>
                  {!canAuthorize ? (
                    <p className="text-[12px] text-muted">Só o administrador vincula este número à equipe.</p>
                  ) : authorizingPeer === caller.peer ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={selectedProfileForCaller}
                        onChange={(e) => onSelectProfile(e.target.value)}
                        className="h-8.5 text-[12.5px]"
                      >
                        <option value="">Selecionar vendedor da equipe...</option>
                        {/* A equipe toda: quem mais precisa do vínculo é quem ainda não está na lista de acesso. */}
                        {users.map((u) => {
                          const phone = allowlist.find((m) => m.profileId === u.id)?.phone;
                          return (
                            <option key={u.id} value={u.id}>
                              {u.name} ({ROLE_LABEL[u.role]}){phone ? ` · substitui ${formatPhone(phone)}` : ""}
                            </option>
                          );
                        })}
                      </Select>
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() => onConfirmAuthorize(caller)}
                      >
                        Confirmar vínculo
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={onCancelAuthorize}
                      >
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => onStartAuthorize(caller.peer)}
                    >
                      Autorizar na Lista de Acesso
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
