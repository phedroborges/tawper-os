"use client";

import { AlertTriangle, ArrowLeft, Check, GitMerge, LocateFixed, MessageCircle, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AIBadge, AIPanel, AIThinking } from "@/components/ai/ai";
import { StagePill } from "@/components/crm/crm";
import { PinPicker } from "@/components/maps/PinPicker";
import { PlaceSearch } from "@/components/maps/PlaceSearch";
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from "@/components/ui/primitives";
import { extractLead } from "@/lib/ai";
import { aiExtractLead } from "@/server/ai/actions";
import { isManager, ACTIVITY_TYPES, CARGOS_SUGERIDOS, influenciaDoPapel, MARCAS, ORIGENS, PAPEIS, PAPEL_GUIA, papelRotulo, PRENSAS, RAMOS } from "@/lib/constants";
import { fmtDate, fromInputDate, relUtil, toInputDate } from "@/lib/dates";
import { formatCNPJ, formatWhatsApp, isValidCNPJ, isValidEmail, isValidWhatsApp, onlyDigits, storedCNPJ, storedWhatsApp } from "@/lib/br-ids";
import { formatCEP, isValidCEP, lookupViaCep, normalizeCEP } from "@/lib/cep";
import { currentDealOf } from "@/lib/selectors";
import { useCurrentUser, useStore } from "@/lib/store";
import type { ActivityType, Company, Papel, Prensa, Prioridade, Urgencia } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { regionForUf } from "@/lib/regions";
import { cn, nameSimilarity } from "@/lib/utils";
import { useCurrentLocation } from "@/lib/use-current-location";
import { geocodeCepOrAddress } from "@/server/geo/geocode";

function NovaEmpresa() {
  const params = useSearchParams();
  const convId = params.get("conv") ?? undefined;
  // Vindo da conversa do WhatsApp: o número (e o nome que o cliente usa) já entram no contato.
  const fromChat = { whatsapp: params.get("whatsapp") ?? "", nome: params.get("contato") ?? "" };
  const s = useStore();
  const user = useCurrentUser();
  const router = useRouter();
  const toast = useUI((u) => u.toast);
  const conv = s.conversations.find((c) => c.id === convId);
  const [lead, setLead] = useState<ReturnType<typeof extractLead>>();
  const [reading, setReading] = useState(Boolean(convId));
  const [filled, setFilled] = useState(false);
  const [f, setF] = useState({
    nome: "", razaoSocial: "", cnpj: "", cep: "", endereco: "", cidade: "", uf: "SP", regiao: "", ramo: "", origem: fromChat.whatsapp ? "WhatsApp" : "Visita de prospecção", ownerId: user.id,
    urgencia: "Média" as Urgencia, colhedoras: "", prensa: "" as Prensa | "", marcaAtual: "", observacoes: "",
    latitude: undefined as number | undefined, longitude: undefined as number | undefined,
    // De onde veio o ponto: rota e "local ok" só tratam como exato o que não é centro da cidade.
    geoPrecisao: undefined as Company["geoPrecisao"],
  });
  const [ct, setCt] = useState({ nome: fromChat.nome, cargo: "", papel: "Comprador" as Papel, whatsapp: fromChat.whatsapp ? formatWhatsApp(fromChat.whatsapp) : "", email: "" });
  const [next, setNext] = useState({ titulo: "Qualificar: frota, prensa e fornecedor atual", tipo: "WhatsApp" as ActivityType, due: toInputDate(relUtil(0)), prioridade: "Alta" as Prioridade });
  const [decision, setDecision] = useState<{ kind: "merge"; id: string } | { kind: "new" } | null>(null);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cepStatus, setCepStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [cepHint, setCepHint] = useState("");
  const { gpsLoading, fromGps, setFromGps, fillCurrentLocation, applyPlace, pickKey } = useCurrentLocation({ setF, setCepStatus, setCepHint });
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (!conv || filled) return;
    let alive = true;
    void (async () => {
      const local = extractLead(conv);
      let got = local;
      try {
        got = await aiExtractLead({
          contatoNome: conv.contatoNome,
          telefone: conv.telefone,
          messages: conv.messages.filter((m) => m.from === "cliente" || m.from === "tawper").map((m) => ({ from: m.from, text: m.text })),
          fallback: local,
        });
      } catch {
        got = local;
      }
      if (!alive) return;
      setLead(got);
      setF((x) => ({
        ...x,
        nome: got.empresa,
        cidade: got.cidade,
        uf: got.uf,
        ramo: /usina/i.test(got.empresa) ? "Usina sucroenergética" : x.ramo,
        origem: got.origem,
        ownerId: conv.ownerId,
        urgencia: got.dor ? "Alta" : "Média",
        observacoes: [got.indicacao && `Indicação: ${got.indicacao}.`, got.dor && `Dor relatada: ${got.dor.toLowerCase()}.`, `Interesse: ${got.interesse}.`].filter(Boolean).join(" "),
      }));
      setCt((x) => ({ ...x, nome: got.contatoNome, cargo: got.cargo, papel: got.papel, whatsapp: formatWhatsApp(conv.telefone) }));
      setNext((x) => ({ ...x, titulo: `Responder ${got.contatoNome} e qualificar frota, prensa e fornecedor`, tipo: "WhatsApp" }));
      setReading(false);
      setFilled(true);
    })();
    return () => {
      alive = false;
    };
  }, [conv, filled]);

  const dups = useMemo(() => {
    if (f.nome.trim().length < 4 && onlyDigits(f.cnpj).length < 8 && onlyDigits(ct.whatsapp).length < 8) return [];
    const cnpj = onlyDigits(f.cnpj);
    const phone = onlyDigits(ct.whatsapp).slice(-8);
    const samePhone = new Set(phone.length === 8 ? s.contacts.filter((x) => onlyDigits(x.whatsapp).endsWith(phone)).map((x) => x.companyId) : []);
    return s.companies
      .map((c) => {
        let score = nameSimilarity(f.nome, c.nome);
        const reasons: string[] = [];
        if (score >= 0.6) reasons.push("nome parecido");
        if (f.cidade && c.cidade && f.cidade.toLowerCase() === c.cidade.toLowerCase() && score >= 0.5) {
          score += 0.2;
          reasons.push("mesma cidade");
        }
        if (cnpj.length >= 8 && onlyDigits(c.cnpj) === cnpj) {
          score = 1.5;
          reasons.push("mesmo CNPJ");
        }
        if (samePhone.has(c.id)) {
          score = Math.max(score, 1.2);
          reasons.push("mesmo telefone");
        }
        return { c, score, reasons };
      })
      .filter((x) => x.score >= 0.6)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [f.nome, f.cnpj, f.cidade, ct.whatsapp, s.companies, s.contacts]);

  const needsDecision = dups.length > 0 && !decision;
  const hasCoords = typeof f.latitude === "number" && typeof f.longitude === "number";
  const hasLocation = hasCoords && f.cidade.trim() && (fromGps || isValidCEP(f.cep));
  const valid = f.nome.trim() && hasLocation && ct.nome.trim() && next.titulo.trim();
  // Diz exatamente o que falta (antes a mensagem não citava o CEP, que também é obrigatório).
  const faltando = [
    !f.nome.trim() && "nome fantasia",
    !hasLocation && (f.cidade.trim() ? "CEP válido (ou a localização atual, ou Achar pelo nome)" : "CEP e cidade (ou a localização atual, ou Achar pelo nome)"),
    !ct.nome.trim() && "nome do contato",
    !next.titulo.trim() && "próximo passo",
  ].filter(Boolean);

  // CEP geral da cidade (ex.: 15400-000, comum em usina e fazenda) não está no ViaCEP:
  // com cidade e UF digitadas, o ponto no mapa vai pela cidade (precisão "cidade").
  const locateByCity = async (digits: string, cidade: string, uf: string) => {
    if (digits.length !== 8 || !cidade.trim() || uf.length !== 2) return false;
    setCepStatus("loading");
    setCepHint("Localizando pela cidade…");
    try {
      const geo = await geocodeCepOrAddress({ cep: digits, cidade: cidade.trim(), uf });
      if (!geo.ok) {
        setCepStatus("error");
        setCepHint(geo.reason);
        return false;
      }
      setF((x) => ({ ...x, cep: formatCEP(digits), regiao: regionForUf(uf), latitude: geo.lat, longitude: geo.lng, geoPrecisao: "cidade" }));
      setCepStatus("ok");
      setCepHint(`${cidade.trim()}/${uf} · CEP geral: mapa pela cidade`);
      return true;
    } catch {
      setCepStatus("error");
      setCepHint("Não foi possível localizar a cidade agora.");
      return false;
    }
  };
  const retryByCity = () => {
    if (cepStatus === "error" && !fromGps && !hasCoords) void locateByCity(normalizeCEP(f.cep), f.cidade, f.uf);
  };

  const resolveCep = async (raw: string) => {
    const digits = normalizeCEP(raw);
    if (digits.length !== 8) {
      setCepStatus("idle");
      setCepHint("");
      if (!fromGps) setF((x) => ({ ...x, latitude: undefined, longitude: undefined }));
      return;
    }
    setFromGps(false);
    setCepStatus("loading");
    setCepHint("Consultando CEP…");
    try {
      const addr = await lookupViaCep(digits);
      if (!addr) {
        setF((x) => ({ ...x, latitude: undefined, longitude: undefined }));
        if (await locateByCity(digits, f.cidade, f.uf)) return;
        setCepStatus("error");
        setCepHint("CEP não está nos Correios. Se for o CEP geral da cidade, digite a cidade e a UF.");
        return;
      }
      const geo = await geocodeCepOrAddress({
        cep: addr.cep,
        cidade: addr.cidade,
        uf: addr.uf,
      });
      const place = { cep: formatCEP(addr.cep), cidade: addr.cidade, uf: addr.uf, regiao: regionForUf(addr.uf) };
      if (!geo.ok) {
        setCepStatus("error");
        setCepHint(geo.reason);
        setF((x) => ({ ...x, ...place, latitude: undefined, longitude: undefined }));
        return;
      }
      setF((x) => ({
        ...x,
        ...place,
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
      setF((x) => ({ ...x, latitude: undefined, longitude: undefined }));
    }
  };

  const save = async () => {
    setTouched(true);
    if (!valid || needsDecision) return;
    if (!hasCoords) {
      toast("Localização pendente", { sub: "Informe um CEP válido, use a localização atual ou “Achar pelo nome”.", tone: "warn" });
      return;
    }
    if (!fromGps && !isValidCEP(f.cep)) {
      toast("CEP ou GPS", { sub: "Informe o CEP, use a localização atual ou “Achar pelo nome”.", tone: "warn" });
      return;
    }
    if (f.cnpj.trim() && !isValidCNPJ(f.cnpj)) {
      toast("CNPJ inválido", { sub: "Informe 14 dígitos com os dígitos verificadores corretos.", tone: "warn" });
      return;
    }
    if (ct.whatsapp.trim() && !isValidWhatsApp(ct.whatsapp)) {
      toast("WhatsApp inválido", { sub: "Use um celular brasileiro com DDD, no formato (64) 99999-9999.", tone: "warn" });
      return;
    }
    if (ct.email.trim() && !isValidEmail(ct.email)) {
      toast("E-mail inválido", { sub: "Use o formato nome@empresa.com.br.", tone: "warn" });
      return;
    }
    const company: Partial<Company> & { nome: string } = {
      nome: f.nome.trim(),
      razaoSocial: f.razaoSocial.trim() || f.nome.trim(),
      cnpj: storedCNPJ(f.cnpj),
      cep: isValidCEP(f.cep) ? normalizeCEP(f.cep) : undefined,
      endereco: f.endereco.trim() || undefined,
      cidade: f.cidade.trim(),
      uf: f.uf,
      latitude: f.latitude,
      longitude: f.longitude,
      geoPrecisao: hasCoords ? f.geoPrecisao : undefined,
      regiao: regionForUf(f.uf) || undefined,
      ramo: f.ramo || undefined,
      origem: f.origem,
      ownerId: f.ownerId,
      urgencia: f.urgencia,
      colhedoras: f.colhedoras ? Number(f.colhedoras) : undefined,
      prensa: (f.prensa || undefined) as Prensa | undefined,
      marcaAtual: f.marcaAtual || undefined,
      observacoes: f.observacoes || undefined,
    };
    const payload = {
      company,
      contacts: [{ nome: ct.nome.trim(), cargo: ct.cargo, papel: ct.papel, influencia: influenciaDoPapel(ct.papel), whatsapp: storedWhatsApp(ct.whatsapp), email: ct.email || undefined, canal: "WhatsApp" as const, autorizaContato: true, ativo: true }],
      firstActivity: { tipo: next.tipo, titulo: next.titulo, dueAt: fromInputDate(next.due, 10), prioridade: next.prioridade, ownerId: f.ownerId },
      conversationId: convId,
    };
    if (decision?.kind === "merge") {
      setSaving(true);
      try {
        const id = await s.mergeIntoCompany(decision.id, payload);
        toast("Registros unidos — histórico preservado", { sub: "Dados novos incorporados e primeiro próximo passo criado" });
        router.push(`/empresas/${id}`);
      } catch (e) {
        toast("Não foi possível unir os registros", { tone: "warn", sub: e instanceof Error ? e.message : undefined });
      } finally {
        setSaving(false);
      }
      return;
    }
    if (process.env.NEXT_PUBLIC_TAWPER_USE_SUPABASE !== "true") {
      const id = s.createCompany(payload);
      toast("Empresa cadastrada", { sub: "Oportunidade criada em Lead desconhecido com o primeiro próximo passo" });
      router.push(`/empresas/${id}`);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/crm/mutate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "createCompany", actorId: user.id, ...payload }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast(body.error ?? "Não foi possível salvar no banco", { tone: "warn" });
        return;
      }
      s.adoptSaved(body);
      toast("Empresa cadastrada no banco", { sub: "Oportunidade criada em Lead desconhecido com o primeiro próximo passo" });
      router.push(`/empresas/${body.company.id}`);
    } catch {
      toast("Não foi possível salvar no banco", { tone: "warn" });
    } finally {
      setSaving(false);
    }
  };

  const req = (v: string) => touched && !v.trim();

  return (
    <div>
      <Link href={conv ? `/conversas?c=${conv.id}` : "/carteira"} className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-muted hover:text-ink">
        <ArrowLeft size={14} /> {conv ? "Voltar para a conversa" : "Carteira"}
      </Link>
      <PageHeader kicker="Fluxo 7.1 · Entrada de novo cliente" title="Nova empresa" subtitle="Dados mínimos, verificação de duplicidade e o primeiro próximo passo. O resto a conta ganha ao longo da jornada." />

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 space-y-5">
          {conv && (
            <AIPanel title={reading ? "Lendo a conversa do WhatsApp…" : `Dados extraídos da conversa com ${conv.contatoNome}`} action={!reading && <AIBadge label="preenchido pela IA" />}>
              {reading ? (
                <AIThinking steps={["Lendo as mensagens do contato", "Identificando empresa, cidade e papel", "Buscando cadastros parecidos", "Preenchendo o formulário"]} className="border-0 bg-transparent p-0" />
              ) : (
                <div className="space-y-2">
                  <div className="rounded-[5px] border border-line bg-soft/40 p-2.5 text-[12.5px] text-ink/80">
                    <MessageCircle size={13} className="mr-1 inline text-ok" />“{conv.messages.filter((m) => m.from === "cliente").at(-1)?.text}”
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[12px]">
                    {[
                      ["Empresa", lead?.empresa],
                      ["Cidade", `${lead?.cidade}/${lead?.uf}`],
                      ["Contato", `${lead?.contatoNome} · ${papelRotulo(lead?.papel)}`],
                      ["Origem", lead?.indicacao ? `indicação (${lead.indicacao})` : lead?.origem],
                      ["Interesse", lead?.interesse],
                    ].map(([k, v]) => (
                      <span key={k} className="rounded-[4px] bg-ai-soft px-2 py-1 text-ai">
                        <b>{k}:</b> {v}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11.5px] text-muted">Confira e complete. Nada é salvo sem sua confirmação.</p>
                </div>
              )}
            </AIPanel>
          )}

          <Card>
            <CardHeader title="Dados da empresa" />
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
              <Field label="Nome fantasia" required className="lg:col-span-4">
                <Input value={f.nome} onChange={(e) => { setF({ ...f, nome: e.target.value }); setDecision(null); }} className={cn(req(f.nome) && "border-brand")} placeholder="Ex.: Usina Vale do Sol Bioenergia" />
              </Field>
              <Field label="CNPJ" hint="opcional" className="lg:col-span-2">
                <Input value={f.cnpj} inputMode="numeric" autoComplete="off" maxLength={18} onChange={(e) => { setF({ ...f, cnpj: formatCNPJ(e.target.value) }); setDecision(null); }} placeholder="00.000.000/0000-00" />
              </Field>
              <Field
                label="CEP"
                required={!fromGps}
                className="lg:col-span-2"
                hint={cepHint || (fromGps ? "ponto no mapa definido: CEP opcional" : "preenche cidade, UF e região")}
              >
                <Input
                  value={f.cep}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  maxLength={9}
                  placeholder="00000-000"
                  className={cn(
                    touched && !fromGps && !isValidCEP(f.cep) && "border-brand",
                    cepStatus === "ok" && "border-ok",
                    cepStatus === "error" && "border-brand",
                  )}
                  onChange={(e) => {
                    const cep = formatCEP(e.target.value);
                    setFromGps(false);
                    setF((x) => ({ ...x, cep, latitude: undefined, longitude: undefined }));
                    setCepStatus("idle");
                    setCepHint("");
                    if (normalizeCEP(cep).length === 8) void resolveCep(cep);
                  }}
                  onBlur={() => {
                    if (normalizeCEP(f.cep).length === 8 && !fromGps) void resolveCep(f.cep);
                  }}
                />
              </Field>
              <div className="lg:col-span-4 flex flex-col gap-2 sm:flex-row sm:items-end">
                <Field label="Endereço" className="min-w-0 flex-1" hint="rua, número e bairro (manual)">
                  <Input
                    value={f.endereco}
                    onChange={(e) => setF({ ...f, endereco: e.target.value })}
                    placeholder="Ex.: Rodovia GO-306, km 12 — Zona Rural"
                  />
                </Field>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 sm:mb-0.5"
                  disabled={gpsLoading || cepStatus === "loading"}
                  onClick={() => void fillCurrentLocation()}
                >
                  <LocateFixed size={14} />
                  {gpsLoading ? "Localizando…" : "Preencher com localização atual"}
                </Button>
              </div>
              <div className="sm:col-span-2 lg:col-span-6">
                <Button type="button" size="sm" variant={searchOpen ? "primary" : "outline"} aria-expanded={searchOpen} onClick={() => setSearchOpen((v) => !v)}>
                  <Search size={14} /> Achar pelo nome
                </Button>
                <span className="ml-2 text-[12px] text-muted">sem endereço nem CEP: o sistema procura o nome no mapa</span>
              </div>
              {searchOpen && (
                <div className="sm:col-span-2 lg:col-span-6">
                  <PlaceSearch nome={f.nome} cidade={f.cidade.trim()} uf={f.cidade.trim() ? f.uf : ""} onPick={(place) => { applyPlace(place); setSearchOpen(false); }} />
                </div>
              )}
              {pickKey > 0 && fromGps && hasCoords && (
                <div className="sm:col-span-2 lg:col-span-6">
                  <PinPicker
                    key={pickKey}
                    value={{ lat: f.latitude!, lng: f.longitude! }}
                    hint={[f.cidade, f.uf].filter(Boolean).join(", ")}
                    onChange={(pos) => setF((x) => ({ ...x, latitude: pos.lat, longitude: pos.lng, geoPrecisao: "manual" }))}
                  />
                </div>
              )}
              <Field label="Cidade" required hint="preenchida pelo CEP" className="lg:col-span-3">
                <Input value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} onBlur={retryByCity} className={cn(req(f.cidade) && "border-brand")} placeholder="Ex.: Rio Verde" />
              </Field>
              <Field label="UF" hint="preenchida pelo CEP" className="lg:col-span-1">
                <Input
                  value={f.uf}
                  maxLength={2}
                  placeholder="SP"
                  onChange={(e) => setF({ ...f, uf: e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) })}
                  onBlur={retryByCity}
                />
              </Field>
              <Field label="Região" hint="automática pela UF" className="lg:col-span-2">
                <Input value={regionForUf(f.uf) || "—"} readOnly tabIndex={-1} className="bg-soft text-muted" />
              </Field>
              <Field label="Ramo de atividade" hint="o que a empresa é" className="lg:col-span-3">
                <Select value={f.ramo} onChange={(e) => setF({ ...f, ramo: e.target.value })}>
                  <option value="">Selecione…</option>
                  {RAMOS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Origem" hint="de onde veio o contato" className="lg:col-span-3">
                <Select value={f.origem} onChange={(e) => setF({ ...f, origem: e.target.value })}>
                  {ORIGENS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Responsável" className="lg:col-span-2">
                <Select value={f.ownerId} onChange={(e) => setF({ ...f, ownerId: e.target.value })}>
                  {s.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Urgência" hint="Alta = compra neste mês" className="lg:col-span-2">
                <Select value={f.urgencia} onChange={(e) => setF({ ...f, urgencia: e.target.value as Urgencia })}>
                  <option>Alta</option>
                  <option>Média</option>
                  <option>Baixa</option>
                </Select>
              </Field>
              <Field label="Nº de colhedoras" hint="se já souber" className="lg:col-span-2">
                <Input type="number" value={f.colhedoras} onChange={(e) => setF({ ...f, colhedoras: e.target.value })} placeholder="Ex.: 14" />
              </Field>
              <Field label="Tipo de prensa" hint="onde ele prensa a mangueira" className="lg:col-span-3">
                <Select value={f.prensa} onChange={(e) => setF({ ...f, prensa: e.target.value as Prensa })}>
                  <option value="">Ainda não sei</option>
                  {PRENSAS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Marca atual" hint="de quem ele compra hoje" className="lg:col-span-3">
                <Select value={f.marcaAtual} onChange={(e) => setF({ ...f, marcaAtual: e.target.value })}>
                  <option value="">Ainda não sei</option>
                  {MARCAS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Observações" className="lg:col-span-6">
                <Textarea value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} rows={2} placeholder="Ex.: Safra de abril a novembro; compra concentrada na entressafra" />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Contato" kicker="Pelo menos um" />
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
              <Field label="Nome" required className="lg:col-span-2">
                <Input value={ct.nome} onChange={(e) => setCt({ ...ct, nome: e.target.value })} className={cn(req(ct.nome) && "border-brand")} placeholder="Ex.: João Pereira" />
              </Field>
              <Field label="Cargo">
                <Input value={ct.cargo} list="cargos-sugeridos" onChange={(e) => setCt({ ...ct, cargo: e.target.value })} placeholder="Ex.: Gerente agrícola" />
                <datalist id="cargos-sugeridos">{CARGOS_SUGERIDOS.map((c) => <option key={c} value={c} />)}</datalist>
              </Field>
              <Field label="Papel">
                <Select value={ct.papel} onChange={(e) => setCt({ ...ct, papel: e.target.value as Papel })}>
                  {PAPEIS.map((p) => (
                    <option key={p} value={p}>{PAPEL_GUIA[p].rotulo}</option>
                  ))}
                </Select>
                <p className="mt-1 text-[11.5px] text-muted">{PAPEL_GUIA[ct.papel].resumo}</p>
              </Field>
              <Field label="WhatsApp">
                <Input value={ct.whatsapp} inputMode="tel" autoComplete="off" maxLength={15} placeholder="(64) 99999-9999" onChange={(e) => { setCt({ ...ct, whatsapp: formatWhatsApp(e.target.value) }); setDecision(null); }} />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Próximo passo" kicker="A conta já nasce com uma ação agendada" />
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
              <Field label="O que fazer" required className="lg:col-span-6">
                <Input value={next.titulo} onChange={(e) => setNext({ ...next, titulo: e.target.value })} placeholder="Ex.: Ligar para o João e marcar a apresentação" />
              </Field>
              <Field label="Tipo" className="lg:col-span-2">
                <Select value={next.tipo} onChange={(e) => setNext({ ...next, tipo: e.target.value as ActivityType })}>
                  {ACTIVITY_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Vencimento" className="lg:col-span-2">
                <Input type="date" value={next.due} onChange={(e) => setNext({ ...next, due: e.target.value })} />
              </Field>
              <Field label="Prioridade" className="lg:col-span-2">
                <Select value={next.prioridade} onChange={(e) => setNext({ ...next, prioridade: e.target.value as Prioridade })}>
                  <option>Alta</option>
                  <option>Média</option>
                  <option>Baixa</option>
                </Select>
              </Field>
            </div>
          </Card>
        </div>

        <aside className="min-w-0 space-y-5 xl:sticky xl:top-20 xl:self-start">
          <Card className={cn(dups.length ? "border-warn/40" : "")}>
            <CardHeader kicker="O sistema compara nome, CNPJ e telefone" title={dups.length ? `${dups.length} ${dups.length === 1 ? "cadastro parecido" : "cadastros parecidos"}` : "Nenhum cadastro parecido"} />
            <div className="p-4">
              {dups.length === 0 && <p className="text-[12.5px] text-muted">{isManager(user) ? "O sistema verifica nome, CNPJ e telefone em toda a base (inclusive dados importados do Moskit) enquanto você digita." : "O sistema verifica nome, CNPJ e telefone na sua carteira enquanto você digita. Ao salvar, confere o CNPJ em toda a base."}</p>}
              <div className="space-y-3">
                {dups.map(({ c, reasons }) => {
                  const deal = currentDealOf(s, c.id);
                  const nc = s.contacts.filter((x) => x.companyId === c.id).length;
                  const selected = decision?.kind === "merge" && decision.id === c.id;
                  return (
                    <div key={c.id} className={cn("rounded-[6px] border p-3", selected ? "border-navy bg-soft/60" : "border-warn/30 bg-warn-soft/40")}>
                      <div className="flex items-start gap-2">
                        <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" />
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-ink">{c.nome}</div>
                          <div className="text-[11.5px] text-muted">
                            {c.codigo} · {c.cidade}/{c.uf} · criado em {fmtDate(c.createdAt)}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {reasons.map((r) => (
                              <Badge key={r} tone="amber">
                                {r}
                              </Badge>
                            ))}
                            {c.importadoDe && <Badge tone="outline">importado do {c.importadoDe}</Badge>}
                            <StagePill deal={deal} />
                          </div>
                          <div className="mt-1 text-[11.5px] text-muted">
                            {nc} contato(s) · {c.observacoes ?? "sem observações"}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <Button size="xs" variant={selected ? "dark" : "outline"} onClick={() => setDecision({ kind: "merge", id: c.id })}>
                          <GitMerge size={13} /> É a mesma — unir registros
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {dups.length > 0 && (
                <button type="button" onClick={() => setDecision({ kind: "new" })} className={cn("mt-3 w-full rounded-[5px] border px-3 py-2 text-[12.5px] font-semibold", decision?.kind === "new" ? "border-navy bg-navy text-white" : "border-line text-ink hover:border-navy/40")}>
                  É outra empresa — cadastrar como nova
                </button>
              )}
              {decision?.kind === "merge" && (
                <p className="mt-3 flex items-start gap-1.5 text-[12px] text-ink/75">
                  <Sparkles size={13} className="mt-0.5 shrink-0 text-ai" /> Ao unir, o cadastro antigo recebe os dados novos. Contatos, atividades e histórico são preservados e a união fica na auditoria.
                </p>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <div className="label mb-2">Ao salvar, o sistema</div>
            <ul className="square-list space-y-1.5 text-[12.5px] text-ink/80">
              <li>Cria a oportunidade em <b>Lead desconhecido</b> (funil de Aquisição).</li>
              <li>Agenda o primeiro próximo passo para o responsável.</li>
              <li>{conv ? "Vincula a conversa do WhatsApp à empresa e ao contato." : "Coloca o cliente na agenda do responsável."}</li>
              <li>Registra a criação na auditoria.</li>
            </ul>
            <Button variant="primary" size="lg" className="mt-4 w-full" onClick={save} disabled={reading || saving}>
              <Check size={16} /> {saving ? "Salvando no banco…" : decision?.kind === "merge" ? "Unir e salvar" : "Cadastrar empresa"}
            </Button>
            {touched && needsDecision && <p className="mt-2 text-[12px] font-semibold text-warn">Decida sobre a possível duplicidade antes de salvar.</p>}
            {touched && !valid && <p className="mt-2 text-[12px] font-semibold text-brand">Falta preencher: {faltando.join(", ")}.</p>}
          </Card>
        </aside>
      </div>
    </div>
  );
}

export default function NovaEmpresaPage() {
  return (
    <Suspense>
      <NovaEmpresa />
    </Suspense>
  );
}
