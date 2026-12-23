/** Marcadores do texto que entra na fila quando a mensagem original era uma foto ou um vídeo. */
export const PHOTO_FAILED = "[foto não guardada]";
export const VIDEO_REFUSED = "[vídeo não guardado]";

export type WhatsAppAgentImage = { base64: string; sentAt: Date };

/** Código curto da foto: é por ele que a IA diz qual foto vai para qual cliente. */
export const photoCode = (id: string) => id.slice(0, 8);

export const photoText = (id: string, caption: string) => `[foto ${photoCode(id)}] ${caption}`.trim();

const AVISO: Record<string, string> = {
  [PHOTO_FAILED]: "⚠️ Não consegui guardar essa foto. Manda de novo, por favor.",
  [VIDEO_REFUSED]: "⚠️ Vídeo eu não guardo, só foto. Se for prova, manda uma foto.",
};

/** Separa o que a pessoa escreveu do marcador da foto ou do vídeo. */
export function readMediaText(received: string): { question: string; code?: string; aviso?: string } {
  for (const [marker, aviso] of Object.entries(AVISO)) {
    if (received.startsWith(marker)) return { question: received.slice(marker.length).trim(), aviso };
  }
  const photo = /^\[foto ([0-9a-f]{8})\]\s*/.exec(received);
  return photo ? { question: received.slice(photo[0].length).trim(), code: photo[1] } : { question: received };
}

/** O mesmo texto para uma pessoa ler: sem o código interno da foto. */
export const showMediaText = (body: string) => body.replace(/^\[foto [0-9a-f]{8}\]\s*/, "📷 ").replace(/^📷 $/, "📷 Foto");
