
export type WizardStep = 1 | 2 | 3;

export interface ParsedErpResponse {
  ok: boolean;
  usedAi?: boolean;
  fileName?: string;
  pageCount?: number;
  numeroOrcamento?: string;
  valorTotal?: number | null;
  condicaoDetectada?: string | null;
  resumoExecutivo?: string;
  destaques?: string[];
  error?: string;
}

export interface AttachedErpFile {
  file: File;
  bytes: Uint8Array;
  usedAi: boolean;
}

export interface PdfAssetBundle {
  logoPngBytes?: Uint8Array | null;
  capaHeroBytes?: Uint8Array | null;
  reliabilityBytes?: Uint8Array | null;
  terminaisBytes?: Uint8Array | null;
  coresBytes?: Uint8Array | null;
  prensaBytes?: Uint8Array | null;
  hydrasenseBytes?: Uint8Array | null;
}

/** Mantém o valor atual na primeira posição quando ele saiu das opções padrão. */
export function buildTextOptionsList(options: string[], current: string): string[] {
  return options.includes(current) ? options : [current, ...options];
}

export function slugFileName(s: string): string {
  return (
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "Tawper"
  );
}

export function buildProposalPdfFileName(codigo: string, nomeFantasia: string): string {
  return `Proposta-Executiva-${slugFileName(codigo || "Tawper")}-${slugFileName(nomeFantasia || "Cliente")}.pdf`;
}

/** Logo oficial, em PNG porque o PDF não aceita SVG. A tela segue a proporção do arquivo, para não cortar. */
async function getLogoPngBytes(): Promise<Uint8Array | undefined> {
  if (typeof window === "undefined") return undefined;
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Falha ao carregar a logo"));
      img.src = "/brand/tawper-logo-white.svg";
    });
    const canvas = document.createElement("canvas");
    canvas.width = 780;
    canvas.height = Math.round((canvas.width * img.height) / img.width);
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!pngBlob) return undefined;
    return new Uint8Array(await pngBlob.arrayBuffer());
  } catch {
    return undefined;
  }
}

async function loadCompressedJpgBytes(urlPath: string, maxWidth = 1050): Promise<Uint8Array | undefined> {
  if (typeof window === "undefined") return undefined;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`Falha ao carregar ${urlPath}`));
      img.src = urlPath;
    });
    const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
    const w = Math.max(1, Math.round(img.width * ratio));
    const h = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.fillStyle = "#141d35";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const jpgBlob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.78));
    if (!jpgBlob) return undefined;
    return new Uint8Array(await jpgBlob.arrayBuffer());
  } catch {
    return undefined;
  }
}

export async function loadProposalPdfAssets(): Promise<PdfAssetBundle> {
  const [
    logoPngBytes,
    capaHeroBytes,
    reliabilityBytes,
    terminaisBytes,
    coresBytes,
    prensaBytes,
    hydrasenseBytes,
  ] = await Promise.all([
    getLogoPngBytes(),
    loadCompressedJpgBytes("/apresentacao-tawper/assets/geradas/14-capa-terminais-catalogo.png", 1100),
    loadCompressedJpgBytes("/apresentacao-tawper/assets/geradas/23-confiabilidade-cana-usina.png", 1050),
    loadCompressedJpgBytes("/apresentacao-tawper/assets/geradas/17-mangueiras-catalogo.png", 1000),
    loadCompressedJpgBytes("/apresentacao-tawper/assets/geradas/06-sistema-cores.png", 1000),
    loadCompressedJpgBytes("/apresentacao-tawper/assets/geradas/18-prensa-catalogo.png", 1000),
    loadCompressedJpgBytes("/apresentacao-tawper/assets/geradas/22-hydrasense-vertical.png", 1000),
  ]);

  return {
    logoPngBytes: logoPngBytes ?? null,
    capaHeroBytes: capaHeroBytes ?? null,
    reliabilityBytes: reliabilityBytes ?? null,
    terminaisBytes: terminaisBytes ?? null,
    coresBytes: coresBytes ?? null,
    prensaBytes: prensaBytes ?? null,
    hydrasenseBytes: hydrasenseBytes ?? null,
  };
}
