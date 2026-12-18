export async function register() {
  // O agendador roda sempre em produção; cada envio tem a própria chave:
  // confirmação de visita = TAWPER_COMMUNICATIONS_ENABLED; lembrete diário = chave geral em Configurações › Lembretes.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { startCommunicationsScheduler } = await import("./server/communications-scheduler");
  startCommunicationsScheduler();
}
