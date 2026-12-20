import { businessDate } from "./dates";
// Importação da aba "Vendas" da planilha de migração: leitura das colunas, data, valor e checagem de cada linha.
// Puro (sem banco) para ser testado; a gravação fica em server/sales-import.ts.

export interface LinhaVendaBruta {
  linha: number;
  codigo: string;
  nome: string;
  data: string;
  valor: string;
  descricao: string;
  vendedor: string;
}

export type StatusLinha = "ok" | "erro" | "duplicada" | "exemplo";

export interface LinhaVenda {
  linha: number;
  codigo: string;
  nome: string;
  descricao: string;
  vendedorTexto: string;
  companyId?: string;
  empresa?: string;
  sellerId?: string;
  /** yyyy-mm-dd */
  data?: string;
  valor?: number;
  ref: string;
  status: StatusLinha;
  problemas: string[];
}

export function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const COLS: [keyof Omit<LinhaVendaBruta, "linha">, string][] = [
  ["codigo", "codigo da empresa"],
  ["nome", "nome da empresa"],
  ["data", "data da venda"],
  ["valor", "valor"],
  ["descricao", "o que foi vendido"],
  ["vendedor", "vendedor"],
];

/** Acha o cabeçalho (linha com "Código da empresa" e "Valor") e devolve as linhas preenchidas abaixo dele. */
export function linhasDaPlanilha(rows: string[][]): LinhaVendaBruta[] {
  const headerAt = rows.findIndex((r) => r.some((c) => norm(c).startsWith("codigo da empresa")) && r.some((c) => norm(c).startsWith("valor")));
  if (headerAt < 0) throw new Error('Não achei o cabeçalho da aba Vendas ("Código da empresa", "Data da venda", "Valor"…).');
  const header = rows[headerAt].map(norm);
  const idx = Object.fromEntries(COLS.map(([k, label]) => [k, header.findIndex((h) => h.startsWith(label))])) as Record<(typeof COLS)[number][0], number>;
  if (idx.codigo < 0 || idx.data < 0 || idx.valor < 0) throw new Error("A aba Vendas precisa das colunas Código da empresa, Data da venda e Valor.");
  const get = (r: string[], k: (typeof COLS)[number][0]) => (idx[k] >= 0 ? String(r[idx[k]] ?? "").trim() : "");
  const out: LinhaVendaBruta[] = [];
  rows.slice(headerAt + 1).forEach((r, i) => {
    const linha = { linha: headerAt + i + 2, codigo: get(r, "codigo"), nome: get(r, "nome"), data: get(r, "data"), valor: get(r, "valor"), descricao: get(r, "descricao"), vendedor: get(r, "vendedor") };
    if (!linha.codigo && !linha.nome && !linha.data && !linha.valor && !linha.descricao && !linha.vendedor) return;
    // Linha de instrução logo abaixo do cabeçalho.
    if (norm(linha.data).startsWith("uma linha por venda") || norm(linha.valor).startsWith("total da venda")) return;
    out.push(linha);
  });
  return out;
}

/** Data em número do Excel (45730), dd/mm/aaaa ou aaaa-mm-dd → aaaa-mm-dd. */
export function dataDaPlanilha(raw: string): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  const pad = (n: number) => String(n).padStart(2, "0");
  const valid = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return m >= 1 && m <= 12 && y >= 2000 && y <= 2100 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : undefined;
  };
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n < 30000 || n > 80000) return undefined;
    const dt = new Date(Date.UTC(1899, 11, 30) + n * 86_400_000);
    return valid(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (m) return valid(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return valid(Number(m[1]), Number(m[2]), Number(m[3]));
  return undefined;
}

/** "22400", "22.400,50", "R$ 22.400" → número. */
export function valorDaPlanilha(raw: string): number | undefined {
  const s = raw.trim().replace(/^R\$\s*/i, "");
  const br = /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/;
  const decimal = /^\d+\.\d{1,2}$/;
  const n = br.test(s) ? Number(s.replaceAll(".", "").replace(",", ".")) : decimal.test(s) ? Number(s) : NaN;
  const cents = Math.round(n * 100);
  return Number.isSafeInteger(cents) && cents > 0 && cents < 1e14 ? cents / 100 : undefined;
}

/** Referência estável da linha: a mesma venda importada duas vezes não entra de novo. */
export function refDaLinha(codigo: string, data: string | undefined, valor: number | undefined, descricao: string) {
  const base = `${norm(codigo)}|${data ?? ""}|${valor ?? ""}|${norm(descricao)}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x12345678;
  for (let i = 0; i < base.length; i++) {
    const c = base.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return `planilha-${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export interface EmpresaRef {
  id: string;
  codigo: string;
  nome: string;
  razaoSocial?: string;
  ownerId?: string;
}
export interface PessoaRef {
  id: string;
  nome: string;
  short: string;
}

/** Confere cada linha: empresa (pelo código, depois pelo nome), vendedor, data, valor e se já foi importada. */
export function conferirLinhas(brutas: LinhaVendaBruta[], empresas: EmpresaRef[], pessoas: PessoaRef[], refsExistentes: Set<string>): LinhaVenda[] {
  const porCodigo = new Map(empresas.map((e) => [norm(e.codigo), e]));
  const porNome = new Map<string, EmpresaRef[]>();
  for (const e of empresas) {
    for (const n of new Set([norm(e.nome), e.razaoSocial ? norm(e.razaoSocial) : ""])) {
      if (!n) continue;
      porNome.set(n, [...(porNome.get(n) ?? []), e]);
    }
  }
  const pessoaDe = (texto: string) => {
    const t = norm(texto);
    if (!t) return undefined;
    const exatos = pessoas.filter((p) => norm(p.short) === t || norm(p.nome) === t);
    if (exatos.length === 1) return exatos[0];
    const primeiro = pessoas.filter((p) => norm(p.short).split(" ")[0] === t.split(" ")[0] || norm(p.nome).split(" ")[0] === t.split(" ")[0]);
    return primeiro.length === 1 ? primeiro[0] : undefined;
  };
  const vistas = new Set<string>();

  return brutas.map((b) => {
    const problemas: string[] = [];
    const data = dataDaPlanilha(b.data);
    const valor = valorDaPlanilha(b.valor);
    const legacyRef = refDaLinha(b.codigo, data, valor, b.descricao);
    const exemplo = /^ex\d*/i.test(b.codigo.trim()) && /fict/i.test(b.nome);

    let empresa = b.codigo ? porCodigo.get(norm(b.codigo)) : undefined;
    if (!empresa && b.nome) {
      const achadas = porNome.get(norm(b.nome)) ?? [];
      if (achadas.length === 1) empresa = achadas[0];
      else if (achadas.length > 1) problemas.push(`Mais de uma empresa com o nome "${b.nome}": escolha qual.`);
    }
    if (!empresa && !problemas.length) problemas.push(`Empresa "${b.codigo || b.nome}" não encontrada no sistema.`);
    const ref = refDaLinha(empresa?.codigo || b.codigo || b.nome, data, valor, b.descricao);
    if (!data) problemas.push(b.data ? `Data "${b.data}" não reconhecida.` : "Sem data da venda.");
    else if (data > businessDate(new Date())) problemas.push("Data no futuro.");
    if (!valor) problemas.push(b.valor ? `Valor "${b.valor}" não reconhecido.` : "Sem valor.");
    const vendedor = pessoaDe(b.vendedor);
    if (!vendedor) problemas.push(b.vendedor ? `Vendedor "${b.vendedor}" não está na equipe.` : "Sem vendedor.");

    let status: StatusLinha = problemas.length ? "erro" : "ok";
    const jaNoBanco = refsExistentes.has(ref) || refsExistentes.has(legacyRef);
    if (exemplo) status = "exemplo";
    else if (status === "ok" && (jaNoBanco || vistas.has(ref))) status = "duplicada";
    if (status === "ok") vistas.add(ref);

    return {
      linha: b.linha,
      codigo: b.codigo,
      nome: b.nome,
      descricao: b.descricao,
      vendedorTexto: b.vendedor,
      companyId: empresa?.id,
      empresa: empresa ? `${empresa.nome} · ${empresa.codigo}` : undefined,
      sellerId: vendedor?.id,
      data,
      valor,
      ref,
      status,
      problemas: exemplo ? ["Linha de exemplo da planilha: fica de fora."] : status === "duplicada"
          ? [jaNoBanco ? "Esta venda já foi importada." : "Igual a outra linha desta planilha (empresa, data, valor e descrição): entra uma vez só."]
          : problemas,
    };
  });
}
