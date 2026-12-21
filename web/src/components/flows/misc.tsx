"use client";

import { Archive, Building2, ExternalLink, LocateFixed, MapPin, Megaphone, Mic, Trash2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DueLabel, StagePill, StatusBadge, UserAvatar } from "@/components/crm/crm";
import { MoneyInput } from "@/components/ui/money-input";
import { CadastroResumo } from "@/components/crm/CadastroResumo";
import { PinPicker } from "@/components/maps/PinPicker";
import { Modal } from "@/components/ui/overlay";
import { Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { getCurrentPosition } from "@/lib/browser-geo";
import { formatCNPJ, formatCPF, formatWhatsApp, isValidCNPJ, isValidEmail, isValidWhatsApp, storedCNPJ, storedWhatsApp } from "@/lib/br-ids";
import { formatCEP, isValidCEP, lookupViaCep, normalizeCEP } from "@/lib/cep";
import { CARGOS_SUGERIDOS, geoLabel, influenciaDoPapel, isManager, isMuriloLouis, JA_COMPRA, MARCAS, PAPEIS, PAPEL_GUIA, papelRotulo, PRENSAS, RAMOS, placeOf } from "@/lib/constants";
import { cadastroOfCompany, currentDealOf, nextStepOf, qualityOf } from "@/lib/selectors";
import { saveCompanyCadastro, useCurrentUser, useStore } from "@/lib/store";
import { useAction } from "@/lib/use-action";
import type { Company, JaCompra, Papel, Potencial, Prensa, Urgencia } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { cadastroOf, hasRegistrationPhone } from "@/lib/cadastro";
import { CLASSE_LABEL, classeOf, classeRegra, POTENCIAL_DA_CLASSE } from "@/lib/carteira";
import { regionForUf } from "@/lib/regions";
import { routeLabel } from "@/lib/sales-routes";
import { cn } from "@/lib/utils";
import { aiTranscribe } from "@/server/ai/actions";
import { geocodeCepOrAddress, reverseGeocode } from "@/server/geo/geocode";

export function ContactModal({ companyId, preset }: { companyId: string; preset?: { nome?: string; whatsapp?: string } }) {
  const s = useStore();
  const { close, toast } = useUI();
  const company = s.companies.find((c) => c.id === companyId);
  const [f, setF] = useState({ nome: preset?.nome ?? "", cargo: "", papel: "Comprador" as Papel, whatsapp: preset?.whatsapp ?? "", email: "" });
  if (!company) return null;
  const save = () => {
    if (f.whatsapp.trim() && !isValidWhatsApp(f.whatsapp)) {
      toast("WhatsApp inválido", { sub: "Use um celular brasileiro com DDD, no formato (64) 99999-9999.", tone: "warn" });
      return;
    }
    if (f.email.trim() && !isValidEmail(f.email)) {
      toast("E-mail inválido", { sub: "Use o formato nome@empresa.com.br.", tone: "warn" });
      return;
    }
    s.addContact({ companyId, nome: f.nome, cargo: f.cargo, papel: f.papel, influencia: influenciaDoPapel(f.papel), whatsapp: storedWhatsApp(f.whatsapp), email: f.email.trim() || undefined, canal: f.whatsapp ? "WhatsApp" : "E-mail", autorizaContato: true, ativo: true });
    toast("Contato adicionado", { sub: `${f.nome} · ${papelRotulo(f.papel)}` });
    close();
  };
  return (
    <Modal
      onClose={close}
      kicker={company.nome}
      title="Novo contato"
      icon={<UserPlus size={18} />}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={save} disabled={!f.nome.trim()}>
            Salvar contato
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" required>
          <Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus />
        </Field>
        <Field label="Cargo">
          <Input value={f.cargo} list="cargos-sugeridos" onChange={(e) => setF({ ...f, cargo: e.target.value })} placeholder="Ex.: Gerente agrícola" />
          <datalist id="cargos-sugeridos">{CARGOS_SUGERIDOS.map((c) => <option key={c} value={c} />)}</datalist>
          <p className="mt-1 text-[11.5px] text-muted">O que a pessoa é na empresa: nível + área.</p>
        </Field>
        <Field label="Papel na decisão">
          <Select value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value as Papel })}>
            {PAPEIS.map((p) => (
              <option key={p} value={p}>{PAPEL_GUIA[p].rotulo}</option>
            ))}
          </Select>
          <p className="mt-1 text-[11.5px] text-muted">{PAPEL_GUIA[f.papel].resumo} Ex.: {PAPEL_GUIA[f.papel].exemplo}.</p>
        </Field>
        <Field label="WhatsApp">
          <Input value={f.whatsapp} inputMode="tel" autoComplete="off" maxLength={15} onChange={(e) => setF({ ...f, whatsapp: formatWhatsApp(e.target.value) })} placeholder="(64) 99999-9999" />
        </Field>
        <Field label="E-mail">
          <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export function EditCompanyModal({ companyId, queue }: { companyId: string; queue?: string[] }) {
  const s = useStore();
  const me = useCurrentUser();
  const { close, open, toast } = useUI();
  const company = s.companies.find((c) => c.id === companyId);
  const [f, setF] = useState<Partial<Company>>(
    company ? { ...company, cnpj: formatCNPJ(company.cnpj), cep: formatCEP(company.cep) } : {},
  );
  const [cepStatus, setCepStatus] = useState<"idle" | "loading" | "ok" | "error">(
    company?.cep && typeof company.latitude === "number" ? "ok" : typeof company?.latitude === "number" ? "ok" : "idle",
  );
  const [cepHint, setCepHint] = useState(
    company?.latitude != null && company?.longitude != null
      ? `${company.cidade ?? ""}/${company.uf ?? ""} · ${company.latitude.toFixed(5)}, ${company.longitude.toFixed(5)}`.trim()
      : "",
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [fromGps, setFromGps] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [contato, setContato] = useState({ nome: "", whatsapp: "" });
  const [invalidAmount, setInvalidAmount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const manager = isManager(me);
  if (!company) return null;
  const set = <K extends keyof Company>(k: K, v: Company[K]) => setF((x) => ({ ...x, [k]: v }));

  const resolveCep = async (raw: string) => {
    const digits = normalizeCEP(raw);
    if (digits.length !== 8) {
      setCepStatus("idle");
      setCepHint("");
      return;
    }
    setFromGps(false);
    setCepStatus("loading");
    setCepHint("Consultando CEP…");
    try {
      const addr = await lookupViaCep(digits);
      if (!addr) {
        setCepStatus("error");
        setCepHint("CEP não encontrado. Confira os 8 dígitos.");
        return;
      }
      const geo = await geocodeCepOrAddress({
        cep: addr.cep,
        cidade: addr.cidade,
        uf: addr.uf,
      });
      if (!geo.ok) {
        setCepStatus("error");
        setCepHint(geo.reason);
        setF((x) => ({
          ...x,
          cep: formatCEP(addr.cep),
          cidade: addr.cidade,
          uf: addr.uf,
          regiao: regionForUf(addr.uf),
        }));
        return;
      }
      setF((x) => ({
        ...x,
        cep: formatCEP(addr.cep),
        cidade: addr.cidade,
        uf: addr.uf,
        regiao: regionForUf(addr.uf),
        latitude: geo.lat,
        longitude: geo.lng,
        geoPrecisao: geo.source === "cidade" ? "cidade" : "endereco",
      }));
      setCepStatus("ok");
      const origem = geo.source === "google" ? "Google" : geo.source === "nominatim" ? "OpenStreetMap" : "cidade";
      setCepHint(`${addr.cidade}/${addr.uf} · mapa ok (${origem})`);
    } catch {
      setCepStatus("error");
      setCepHint("Não foi possível consultar o CEP agora.");
    }
  };

  const fillCurrentLocation = async () => {
    setGpsLoading(true);
    setCepHint("Obtendo GPS…");
    try {
      const pos = await getCurrentPosition();
      setCepHint("Identificando cidade…");
      const place = await reverseGeocode(pos.lat, pos.lng);
      if (!place.ok) {
        setCepStatus("error");
        setCepHint(place.reason);
        toast("Não foi possível ler a localização", { tone: "warn", sub: place.reason });
        return;
      }
      setFromGps(true);
      setF((x) => ({
        ...x,
        cidade: place.cidade,
        uf: place.uf,
        regiao: regionForUf(place.uf),
        cep: place.cep ? formatCEP(place.cep) : x.cep,
        latitude: place.lat,
        longitude: place.lng,
        geoPrecisao: "manual",
      }));
      setCepStatus("ok");
      setCepHint(`GPS · ${place.cidade}/${place.uf} · ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
      toast("Localização atual aplicada", {
        tone: "ok",
        sub: `${place.cidade}/${place.uf} — coordenadas salvas para as rotas`,
      });
    } catch (e) {
      setCepStatus("error");
      const msg = e instanceof Error ? e.message : "Falha ao obter GPS";
      setCepHint(msg);
      toast("Localização atual", { tone: "warn", sub: msg });
    } finally {
      setGpsLoading(false);
    }
  };

  const rotaIds = f.rotaIds ?? [];
  const routeById = new Map(s.salesRoutes.map((r) => [r.id, r]));
  // Primeiro as rotas do responsável pelo cliente; depois as dos outros vendedores.
  const ownerNow = f.ownerId ?? company.ownerId;
  const addableRoutes = s.salesRoutes
    .filter((r) => !rotaIds.includes(r.id))
    .sort((a, b) => Number(b.ownerId === ownerNow) - Number(a.ownerId === ownerNow) || a.nome.localeCompare(b.nome, "pt-BR"));
  const setRotas = (ids: string[]) =>
    setF((x) => ({ ...x, rotaIds: ids, rotas: ids.map((id) => routeById.get(id)?.nome ?? "").filter(Boolean) }));

  const phoneContacts = s.contacts.filter((x) => x.companyId === company.id && x.ativo && hasRegistrationPhone(x.whatsapp));
  const contatoTyped = Boolean(contato.nome.trim() || contato.whatsapp.trim());
  const contatoOk = contato.nome.trim().length >= 2 && isValidWhatsApp(contato.whatsapp);
  const cad = cadastroOf(f, phoneContacts.length > 0 || contatoOk, s.salesRoutes.map((r) => r.nome));
  const classeAtual = classeOf(f.potencialMensal, s.config.carteira);
  const next = () => (queue?.length ? open({ kind: "editCompany", companyId: queue[0]!, queue: queue.slice(1) }) : close());

  const save = async (goNext = false) => {
    if (contatoTyped && !contatoOk) {
      toast("Contato incompleto", { sub: "Informe o nome e o WhatsApp com DDD, ou deixe os dois em branco.", tone: "warn" });
      return;
    }
    if (String(f.cep ?? "").trim() && !isValidCEP(f.cep)) {
      toast("CEP inválido", { sub: "Informe 8 dígitos ou deixe em branco.", tone: "warn" });
      return;
    }
    if (isValidCEP(f.cep) && !fromGps && (typeof f.latitude !== "number" || typeof f.longitude !== "number")) {
      toast("Localização pendente", { sub: "Aguarde o CEP carregar a posição, use o GPS ou limpe o CEP.", tone: "warn" });
      return;
    }
    const keys: (keyof Company)[] = [
      "nome", "razaoSocial", "cnpj", "cpf", "compra", "cep", "endereco", "cidade", "uf", "latitude", "longitude", "geoPrecisao", "regiao", "ramo",
      "colhedoras", "modelos", "prensa", "marcaAtual", "concorrente", "potencial", "potencialMensal", "urgencia",
      "ownerId", "observacoes", "influenciadoraId", "condicaoDependencia", "foco",
    ];
    const patch: Partial<Company> = {};
    keys.forEach((k) => {
      let next = f[k];
      let prev = company[k];
      if (k === "cep") {
        next = f.cep ? normalizeCEP(f.cep) : undefined;
        prev = company.cep ? normalizeCEP(company.cep) : undefined;
      }
      if (next !== prev) (patch as Record<string, unknown>)[k] = next;
    });
    if (String(f.cnpj ?? "").trim() && !isValidCNPJ(f.cnpj)) {
      toast("CNPJ inválido", { sub: "Informe 14 dígitos com os dígitos verificadores corretos.", tone: "warn" });
      return;
    }
    if ("latitude" in patch || "longitude" in patch) {
      Object.assign(patch, { latitude: f.latitude ?? null, longitude: f.longitude ?? null });
    }
    if ("potencialMensal" in patch && !patch.potencialMensal) patch.potencialMensal = 0;
    if ("cnpj" in patch) patch.cnpj = storedCNPJ(patch.cnpj);
    const cpfDigits = String(f.cpf ?? "").replace(/\D/g, "");
    if (cpfDigits && cpfDigits.length !== 11) {
      toast("CPF inválido", { sub: "Informe os 11 dígitos ou deixe em branco.", tone: "warn" });
      return;
    }
    if ("cpf" in patch) patch.cpf = cpfDigits || undefined;
    const sameRoutes = [...(f.rotaIds ?? [])].sort().join("|") === [...(company.rotaIds ?? [])].sort().join("|");
    if (!sameRoutes) {
      patch.rotaIds = f.rotaIds ?? [];
      patch.rotas = f.rotas ?? [];
    }
    if (!Object.keys(patch).length && !contatoOk) {
      if (goNext) next();
      else close();
      return;
    }
    setSaving(true);
    try {
      await saveCompanyCadastro(
        company.id,
        patch,
        contatoOk
          ? { companyId: company.id, nome: contato.nome.trim(), cargo: "", papel: "Comprador", influencia: influenciaDoPapel("Comprador"), whatsapp: contato.whatsapp, canal: "WhatsApp", autorizaContato: true, ativo: true }
          : undefined,
      );
      toast(cad.complete ? "Cadastro completo" : "Cadastro salvo", {
        tone: "ok",
        sub: cad.complete ? `${company.nome} · a tarefa de cadastro foi concluída` : `${company.nome} · falta ${cad.missing.map((m) => m.label.toLowerCase()).join(", ")}`,
      });
      if (goNext) next();
      else close();
    } catch (e) {
      toast("Não foi possível salvar o cadastro", { tone: "warn", sub: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };
  const busy = invalidAmount || saving || cepStatus === "loading" || gpsLoading;
  return (
    <Modal
      onClose={close}
      size="lg"
      kicker={queue ? `${company.codigo} · faltam ${queue.length} depois deste` : company.codigo}
      title={queue ? company.nome : "Editar cadastro"}
      icon={<Building2 size={18} />}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>
            {queue ? "Parar" : "Cancelar"}
          </Button>
          {queue && queue.length > 0 && (
            <Button variant="ghost" onClick={next} disabled={saving}>
              Pular
            </Button>
          )}
          <Button variant={queue?.length ? "outline" : "primary"} onClick={() => void save(false)} disabled={busy}>
            {saving ? "Salvando…" : "Salvar"}
          </Button>
          {queue && queue.length > 0 && (
            <Button variant="primary" onClick={() => void save(true)} disabled={busy}>
              Salvar e próximo
            </Button>
          )}
        </>
      }
    >
      <CadastroResumo cad={cad} className="mb-3" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Nome fantasia" className="lg:col-span-2">
          <Input value={f.nome ?? ""} onChange={(e) => set("nome", e.target.value)} />
        </Field>
        <Field label="CNPJ" hint="ou o CPF, abaixo">
          <Input value={f.cnpj ?? ""} inputMode="numeric" autoComplete="off" maxLength={18} onChange={(e) => set("cnpj", formatCNPJ(e.target.value))} placeholder="00.000.000/0000-00" />
        </Field>
        <Field label="Razão social" className="lg:col-span-2">
          <Input value={f.razaoSocial ?? ""} onChange={(e) => set("razaoSocial", e.target.value)} />
        </Field>
        <Field label="CPF" hint="quando compra como pessoa física">
          <Input value={formatCPF(f.cpf)} inputMode="numeric" autoComplete="off" maxLength={14} onChange={(e) => set("cpf", e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="000.000.000-00" />
        </Field>
        <Field label="Rotas" className="lg:col-span-2" hint={manager ? "pode estar em mais de uma · crie rotas em Rotas › Gerenciar" : "pode estar em mais de uma"}>
          <div className="flex flex-wrap items-center gap-1.5">
            {rotaIds.map((id) => {
              const r = routeById.get(id);
              const other = r?.ownerId && r.ownerId !== ownerNow;
              return (
                <span key={id} className="inline-flex items-center gap-1 rounded-full border border-line bg-soft px-2.5 py-1 text-[12px] text-ink">
                  {r ? routeLabel(r, s.users) : "Rota"}
                  {other && <span className="text-amber-700">· outra carteira</span>}
                  <button type="button" aria-label={`Tirar da rota ${r?.nome ?? ""}`} className="text-muted hover:text-brand" onClick={() => setRotas(rotaIds.filter((x) => x !== id))}>
                    ×
                  </button>
                </span>
              );
            })}
            {addableRoutes.length > 0 ? (
              <Select value="" onChange={(e) => e.target.value && setRotas([...rotaIds, e.target.value])} className="h-8 w-auto min-w-40 text-[12.5px]" aria-label="Incluir em uma rota">
                <option value="">{rotaIds.length ? "+ outra rota" : "Escolher rota…"}</option>
                {addableRoutes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {routeLabel(r, s.users)}
                  </option>
                ))}
              </Select>
            ) : (
              !rotaIds.length && <span className="text-[12px] text-muted">Nenhuma rota criada ainda.</span>
            )}
          </div>
        </Field>
        <Field label="Já compra da Tawper?" hint="“Não sei” sai sozinho na primeira venda">
          <Select value={f.compra ?? "Não sei"} onChange={(e) => set("compra", e.target.value as JaCompra)}>
            {JA_COMPRA.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Select>
        </Field>
        <Field label="CEP" hint={cepHint || (fromGps ? "GPS ativo — CEP opcional" : "preenche cidade, UF e o local no mapa")}>
          <Input
            value={f.cep ?? ""}
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={9}
            placeholder="00000-000"
            className={cn(cepStatus === "ok" && "border-ok", cepStatus === "error" && "border-brand")}
            onChange={(e) => {
              const cep = formatCEP(e.target.value);
              setFromGps(false);
              setF((x) => ({ ...x, cep, latitude: undefined, longitude: undefined, geoPrecisao: undefined }));
              setCepStatus("idle");
              setCepHint("");
              if (normalizeCEP(cep).length === 8) void resolveCep(cep);
            }}
            onBlur={() => {
              if (normalizeCEP(f.cep).length === 8) void resolveCep(String(f.cep));
            }}
          />
        </Field>
        <Field label="Endereço" className="lg:col-span-2" hint="rua, número e bairro (manual)">
          <Input value={f.endereco ?? ""} onChange={(e) => set("endereco", e.target.value)} placeholder="Ex.: Rodovia GO-306, km 12 — Zona Rural" />
        </Field>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3">
          <Button type="button" size="sm" variant="outline" disabled={gpsLoading || cepStatus === "loading"} onClick={() => void fillCurrentLocation()}>
            <LocateFixed size={14} />
            {gpsLoading ? "Localizando…" : "Estou no cliente (GPS)"}
          </Button>
          <Button type="button" size="sm" variant={pinOpen ? "primary" : "outline"} onClick={() => setPinOpen((v) => !v)}>
            <MapPin size={14} /> {pinOpen ? "Fechar mapa" : "Ajustar no mapa"}
          </Button>
          <span className={cn("text-[12px]", cad.checks.local ? "text-muted" : "text-amber-700")}>{geoLabel(f)}</span>
        </div>
        {pinOpen && (
          <div className="sm:col-span-2 lg:col-span-3">
            <PinPicker
              value={typeof f.latitude === "number" && typeof f.longitude === "number" ? { lat: f.latitude, lng: f.longitude } : null}
              hint={[f.cidade, f.uf].filter(Boolean).join(", ")}
              onChange={(pos) => {
                setF((x) => ({ ...x, latitude: pos.lat, longitude: pos.lng, geoPrecisao: "manual" }));
                setCepStatus("ok");
                setCepHint(`Pino no mapa · ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`);
              }}
            />
          </div>
        )}
        <Field label="Cidade" hint="preenchida pelo CEP">
          <Input value={f.cidade ?? ""} onChange={(e) => set("cidade", e.target.value)} />
        </Field>
        <Field label="UF" hint="preenchida pelo CEP">
          <Input value={f.uf ?? ""} maxLength={2} placeholder="SP" onChange={(e) => set("uf", e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))} />
        </Field>
        <Field label="Região" hint="automática pela UF">
          <Input value={regionForUf(f.uf) || "—"} readOnly tabIndex={-1} className="bg-soft text-muted" />
        </Field>
        <Field label="Ramo">
          <Select value={f.ramo ?? ""} onChange={(e) => set("ramo", e.target.value)}>
            <option value="">—</option>
            {f.ramo && !RAMOS.includes(f.ramo) && <option>{f.ramo}</option>}
            {RAMOS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Select>
        </Field>
        <Field
          label="Potencial mensal (R$)"
          hint={classeAtual ? `${CLASSE_LABEL[classeAtual]} · ${classeRegra(s.config.carteira)}` : classeRegra(s.config.carteira)}
        >
          <MoneyInput
            placeholder="Ex.: 30.000"
            onInvalidChange={setInvalidAmount}
            value={f.potencialMensal}
            onValueChange={(v) => {
              const mensal = v && v > 0 ? v : undefined;
              const classe = classeOf(mensal, s.config.carteira);
              setF((x) => ({ ...x, potencialMensal: mensal, potencial: classe ? POTENCIAL_DA_CLASSE[classe] : x.potencial }));
            }}
          />
        </Field>
        <Field label="Responsável">
          <Select value={f.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
            {s.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2 lg:col-span-3">
          <Checkbox
            checked={Boolean(f.foco)}
            onChange={(v) => set("foco", v)}
            label="Conta foco"
            sub={`acompanhamento mais próximo: alerta se passar ${s.config.carteira.focoDias} dias sem contato`}
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <div className="label mb-1">Contato com WhatsApp</div>
          {phoneContacts.length > 0 ? (
            <div className="text-[12.5px] text-ink">
              {phoneContacts
                .slice(0, 3)
                .map((x) => `${x.nome} · ${formatWhatsApp(x.whatsapp)}`)
                .join("  |  ")}
              {phoneContacts.length > 3 ? ` e mais ${phoneContacts.length - 3}` : ""}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <Input value={contato.nome} onChange={(e) => setContato((x) => ({ ...x, nome: e.target.value }))} placeholder="Nome de quem compra ou decide" />
              <Input value={formatWhatsApp(contato.whatsapp)} inputMode="tel" onChange={(e) => setContato((x) => ({ ...x, whatsapp: e.target.value }))} placeholder="WhatsApp com DDD" />
            </div>
          )}
        </div>
      </div>

      <button type="button" onClick={() => setMoreOpen((v) => !v)} className="mt-4 flex w-full items-center justify-between rounded-[6px] border border-line px-3 py-2 text-left text-[12.5px] font-semibold text-navy-3 hover:bg-soft">
        Mais detalhes: frota, prensa, marca, concorrente, observações
        <span className="text-muted">{moreOpen ? "−" : "+"}</span>
      </button>
      {moreOpen && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Nº de colhedoras">
            <Input type="number" placeholder="Ex.: 14" value={f.colhedoras ?? ""} onChange={(e) => set("colhedoras", e.target.value ? Number(e.target.value) : undefined)} />
          </Field>
          <Field label="Modelos">
            <Input placeholder="Ex.: John Deere CH570, Case A8800" value={f.modelos ?? ""} onChange={(e) => set("modelos", e.target.value)} />
          </Field>
          <Field label="Tipo de prensa">
            <Select value={f.prensa ?? ""} onChange={(e) => set("prensa", (e.target.value || undefined) as Prensa)}>
              <option value="">—</option>
              {PRENSAS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </Select>
          </Field>
          <Field label="Marca atual">
            <Select value={f.marcaAtual ?? ""} onChange={(e) => set("marcaAtual", e.target.value)}>
              <option value="">—</option>
              {MARCAS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </Select>
          </Field>
          <Field label="Concorrente">
            <Input placeholder="Ex.: Hidráulica Paulista (revenda Gates)" value={f.concorrente ?? ""} onChange={(e) => set("concorrente", e.target.value)} />
          </Field>
          <Field label="Potencial" hint={classeAtual ? "segue a classe do potencial mensal" : "preencha o potencial mensal"}>
            <Select disabled={Boolean(classeAtual)} value={f.potencial ?? ""} onChange={(e) => set("potencial", (e.target.value || undefined) as Potencial)}>
              <option value="">—</option>
              <option>Alto</option>
              <option>Médio</option>
              <option>Baixo</option>
            </Select>
          </Field>
          <Field label="Urgência">
            <Select value={f.urgencia} onChange={(e) => set("urgencia", e.target.value as Urgencia)}>
              <option>Alta</option>
              <option>Média</option>
              <option>Baixa</option>
            </Select>
          </Field>
          <Field label="Empresa influenciadora" hint="dependência comercial" className="lg:col-span-2">
            <Select value={f.influenciadoraId ?? ""} onChange={(e) => set("influenciadoraId", e.target.value || undefined)}>
              <option value="">Nenhuma</option>
              {s.companies
                .filter((c) => c.id !== company.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Condição de avanço" className="sm:col-span-2 lg:col-span-3">
            <Input value={f.condicaoDependencia ?? ""} onChange={(e) => set("condicaoDependencia", e.target.value)} placeholder="Ex.: só avança se a usina homologar" />
          </Field>
          <Field label="Observações" className="sm:col-span-2 lg:col-span-3">
            <Textarea value={f.observacoes ?? ""} onChange={(e) => set("observacoes", e.target.value)} rows={2} />
          </Field>
        </div>
      )}
    </Modal>
  );
}

export function CobrancaModal({ companyId, texto: initial }: { companyId: string; texto?: string }) {
  const s = useStore();
  const { close, toast } = useUI();
  const company = s.companies.find((c) => c.id === companyId);
  const owner = s.users.find((u) => u.id === company?.ownerId);
  const next = company ? nextStepOf(s, company.id) : undefined;
  const [texto, setTexto] = useState(initial ?? "");
  const requestId = useRef<{ key: string; id: string } | null>(null);
  const action = useAction();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const tape = useRef<{ rec: MediaRecorder; stream: MediaStream; chunks: Blob[] } | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const cur = tape.current;
      if (cur && cur.rec.state !== "inactive") cur.rec.stop();
    };
  }, []);

  if (!company || !owner) return null;

  const toggleAudio = async () => {
    if (recording) {
      const cur = tape.current;
      if (cur && cur.rec.state !== "inactive") cur.rec.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast("Áudio indisponível neste navegador", { tone: "warn" });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      tape.current = { rec, stream, chunks };
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        tape.current = null;
        if (alive.current) setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 400) return;
        if (alive.current) setTranscribing(true);
        const fd = new FormData();
        fd.append("file", blob, "cobranca.webm");
        void aiTranscribe(fd)
          .then((res) => {
            if (!alive.current) return;
            if (!res?.trim()) return void toast("Não consegui transcrever o áudio", { sub: "Escreva a cobrança ou tente gravar de novo.", tone: "warn" });
            setTexto((prev) => [prev.trim(), res.trim()].filter(Boolean).join(" "));
          })
          .catch(() => {
            if (alive.current) toast("Não consegui transcrever o áudio", { tone: "warn" });
          })
          .finally(() => {
            if (alive.current) setTranscribing(false);
          });
      };
      rec.start();
      setRecording(true);
    } catch {
      toast("Permita o uso do microfone para gravar áudio", { tone: "warn" });
    }
  };

  const chips = [
    next ? `${owner.short}, como está "${next.titulo}"? Me atualiza até amanhã.` : `${owner.short}, essa conta está sem próximo passo. Define hoje, por favor.`,
    `${owner.short}, vamos rever a estratégia dessa conta na reunião de sexta.`,
    `${owner.short}, se precisar de apoio técnico nessa conta, me chama que eu vou junto.`,
  ];
  const send = async () => {
    const key = JSON.stringify([companyId, owner.id, texto.trim()]);
    if (requestId.current?.key !== key) requestId.current = { key, id: crypto.randomUUID() };
    const commandId = requestId.current.id;
    const ok = await action.run(() => s.sendCobranca({ commandId, companyId, toUserId: owner.id, texto: texto.trim() }));
    if (!ok) return;
    toast(`Cobrança enviada para ${owner.short}`, { sub: "Notificação no app e registro no histórico" });
    close();
  };
  return (
    <Modal
      onClose={close}
      kicker={company.nome}
      title={`Cobrar ${owner.short}`}
      icon={<Megaphone size={18} />}
      footer={
        <>
          <Button
            type="button"
            variant={recording ? "primary" : "outline"}
            onClick={() => void toggleAudio()}
            disabled={transcribing}
            className={cn("mr-auto", recording && "animate-pulse bg-brand text-white border-brand")}
          >
            <Mic size={14} /> {recording ? "Parar áudio" : transcribing ? "Transcrevendo…" : "Gravar áudio"}
          </Button>
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          {action.error && <span className="text-[12.5px] font-medium text-brand">{action.error}</span>}
          <Button variant="primary" onClick={() => void send()} disabled={!texto.trim() || recording || transcribing || action.busy}>
            {action.busy ? "Enviando…" : "Enviar cobrança"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} placeholder={`Fale no microfone ou escreva a cobrança para ${owner.short}…`} autoFocus />
        <div className="flex flex-col gap-1.5">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => setTexto(c)} className="rounded-[4px] border border-dashed border-line px-2.5 py-1.5 text-left text-[12px] text-navy-3 hover:border-navy/40">
              {c}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/** Lista de origem de um indicador (RN-08). */
export function DrillModal({ title, subtitle, companyIds, rows }: { rows?: import("@/lib/selectors").MetricRow[]; title: string; subtitle?: string; companyIds: string[] }) {
  const s = useStore();
  const { close } = useUI();
  const [limit, setLimit] = useState(50);
  if (rows) {
    const companies = new Map(s.companies.map(c => [c.id, c]));
    const visible = rows.filter(row => companies.has(row.companyId));
    return (
      <Modal onClose={close} size="lg" kicker="Composição do indicador" title={title}>
        <p className="mb-3 text-sm text-muted">{subtitle} · {visible.length} registros em {new Set(visible.map(r => r.companyId)).size} empresas</p>
        {visible.length !== rows.length && <p>Há registros fora da sua carteira visível.</p>}
        {!rows.length && <p>Nenhum registro neste recorte.</p>}
        <ul className="divide-y divide-line">
          {visible.slice(0, limit).map(row => (
            <li key={row.id}>
              <Link onClick={close} href={`/empresas/${row.companyId}`} className="block rounded p-3 text-sm hover:bg-soft">
                <strong>{companies.get(row.companyId)?.nome}</strong>
                <span className="block text-xs text-muted">{row.label}</span>
              </Link>
            </li>
          ))}
        </ul>
        {limit < visible.length && <Button onClick={() => setLimit(limit + 50)}>Mostrar mais · {limit} de {visible.length}</Button>}
      </Modal>
    );
  }
  const list = companyIds.map((id) => s.companies.find((c) => c.id === id)).filter(Boolean) as Company[];
  return (
    <Modal onClose={close} size="lg" kicker="Registros que formam este número" title={title}>
      {subtitle && <p className="-mt-1 mb-3 text-[12.5px] text-muted">{subtitle}</p>}
      <div className="overflow-hidden rounded-[6px] border border-line">
        {list.length === 0 && <div className="px-4 py-10 text-center text-[13px] text-muted">Nenhum registro compõe este número agora.</div>}
        {list.map((c) => {
          const deal = currentDealOf(s, c.id);
          const next = nextStepOf(s, c.id);
          const q = qualityOf(s, c);
          return (
            <Link key={c.id} href={`/empresas/${c.id}`} onClick={close} className="flex items-center gap-3 border-b border-line/70 px-4 py-3 last:border-b-0 hover:bg-soft/40">
              <UserAvatar userId={c.ownerId} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-ink">{c.nome}</span>
                  <StagePill deal={deal} />
                  {c.status !== "ativa" && <StatusBadge c={c} />}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] text-muted">
                  <span>
                    {placeOf(c)}
                  </span>
                  {next ? (
                    <span className="inline-flex items-center gap-1">
                      {next.titulo} · <DueLabel iso={next.dueAt} />
                    </span>
                  ) : (
                    <span className="font-semibold text-brand">sem próximo passo</span>
                  )}
                  <span>Cadastro mínimo {cadastroOfCompany(s, c).done}/8 · Qualidade ampliada {q.score}%</span>
                </div>
              </div>
              <ExternalLink size={14} className="text-muted" />
            </Link>
          );
        })}
      </div>
    </Modal>
  );
}

export function DeleteCompanyModal({ companyId }: { companyId: string }) {
  const s = useStore();
  const user = useCurrentUser();
  const router = useRouter();
  const { close, toast } = useUI();
  const company = s.companies.find((c) => c.id === companyId);
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  if (!company || !isMuriloLouis(user)) return null;

  const confirm = async () => {
    if (!isMuriloLouis(user) || motivo.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/crm/mutate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteCompany", id: company.id, actorId: user.id, reason: motivo.trim() }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast(body.error ?? "Não foi possível excluir a empresa", { tone: "warn" });
        return;
      }
      s.removeCompany(company.id);
      toast("Empresa excluída", { sub: company.nome });
      close();
      router.push("/carteira");
    } catch {
      toast("Não foi possível excluir a empresa", { tone: "warn" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={close}
      size="sm"
      kicker="Exclusão administrativa"
      title={company.nome}
      icon={<Trash2 size={18} />}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={confirm} disabled={motivo.trim().length < 3 || busy}>
            {busy ? "Excluindo…" : "Excluir empresa"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[13px] text-ink/80">
          A empresa {company.codigo} sai da carteira, dos funis e do banco. O motivo fica na auditoria. Somente Murilo Louis pode excluir.
        </p>
        <Field label="Motivo" required>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder="Por que esta empresa deve ser excluída" />
        </Field>
      </div>
    </Modal>
  );
}

/** Arquivar cliente: sai da operação ativa, fica guardado e pode ser restaurado. Motivo obrigatório. */
export function ArchiveCompanyModal({ companyId }: { companyId: string }) {
  const s = useStore();
  const { close, toast } = useUI();
  const company = s.companies.find((c) => c.id === companyId);
  const [motivo, setMotivo] = useState("");
  const action = useAction();
  if (!company) return null;
  const confirm = () => {
    void action.run(async () => {
      await s.archiveCompany(company.id, motivo.trim());
      toast("Cliente arquivado", { sub: "Ele sai dos funis e da carteira ativa. Dá para restaurar em Carteira › Arquivados." });
      close();
    });
  };
  return (
    <Modal
      onClose={close}
      size="sm"
      kicker="Arquivar cliente"
      title={company.nome}
      icon={<Archive size={18} />}
      footer={
        <>
          {action.error && <span className="mr-auto text-[12.5px] font-medium text-brand">{action.error}</span>}
          <Button variant="ghost" onClick={close} disabled={action.busy}>
            Cancelar
          </Button>
          <Button variant="dark" onClick={confirm} disabled={motivo.trim().length < 3 || action.busy}>
            {action.busy ? "Arquivando…" : "Arquivar cliente"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[13px] text-ink/80">
          O cliente sai dos funis, dos alertas e da carteira ativa, mas nada é apagado: histórico, contatos e negócios ficam guardados. Você pode restaurá-lo a qualquer momento.
        </p>
        <Field label="Motivo do arquivamento" required>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder="Ex.: empresa encerrou as atividades, cadastro duplicado, sem interesse há mais de 1 ano" />
        </Field>
      </div>
    </Modal>
  );
}
