const TAWPER_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 198.28 52.38" width="396" height="104"><path fill="#FFFFFF" d="M29.41,0L0,0l0,9.56l9.65,0l0,26.6l10.12,0l0,-26.6l9.64,0l0,-9.56Z"/><polygon fill="#E31C3F" points="10.97,52.38 0.25,52.38 11.4,40.31 22.13,40.31 10.97,52.38"/><path fill="#FFFFFF" d="M40.82,16.92c2.1,-2.22 5.29,-3.34 9.57,-3.34c4.32,0 7.51,1.03 9.58,3.08c2.07,2.06 3.1,5.02 3.1,8.88l0,16.57l-9.42,0l0,-3.44c-1.69,2.52 -4.38,3.79 -8.07,3.79c-2.99,0 -5.37,-0.8 -7.15,-2.41c-1.78,-1.6 -2.67,-3.72 -2.67,-6.35c0,-2.84 1.04,-5.02 3.11,-6.52c2.07,-1.5 5.14,-2.25 9.21,-2.25l5.42,0l0,-0.69c0,-1.44 -0.42,-2.54 -1.26,-3.3c-0.84,-0.76 -2.12,-1.14 -3.84,-1.14c-2.55,0 -4.29,0.99 -5.22,2.96l-8.46,-2.34c0.63,-1.35 1.33,-2.52 2.1,-3.5Zm10.02,16.65c1.1,0 2.02,-0.34 2.74,-1.02c0.73,-0.68 1.1,-1.56 1.1,-2.65l0,-1.28l-4.23,0c-2.79,0 -4.18,0.89 -4.18,2.67c0,0.72 0.29,1.29 0.87,1.7c0.58,0.41 1.35,0.58 2.7,0.58Z"/></svg>`;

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

async function getLogoPngBytes(): Promise<Uint8Array | undefined> {
  if (typeof window === "undefined") return undefined;
  try {
    const blob = new Blob([TAWPER_LOGO_SVG], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Falha ao carregar SVG"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 396;
    canvas.height = 104;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      URL.revokeObjectURL(url);
      return undefined;
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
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
