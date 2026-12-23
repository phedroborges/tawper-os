"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { StatePage } from "@/components/ui/StatePage";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[tawper:root-error]", { message: error.message, digest: error.digest });
  }, [error]);

  return (
    <main className="min-h-screen bg-paper">
      <StatePage
        icon={<AlertTriangle size={22} />}
        kicker="Erro inesperado"
        title="Não foi possível carregar esta tela"
        description="Ocorreu uma falha inesperada ao processar a página. Você pode tentar novamente ou voltar para o início."
        referenceId={error.digest}
        actions={
          <>
            <Button variant="primary" size="sm" onClick={() => reset()}>
              <RotateCcw size={14} /> Tentar novamente
            </Button>
            <Link href="/meu-dia">
              <Button variant="outline" size="sm">
                <Home size={14} /> Ir para Meu Dia
              </Button>
            </Link>
          </>
        }
      />
    </main>
  );
}
