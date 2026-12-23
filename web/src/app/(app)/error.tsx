"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { StatePage } from "@/components/ui/StatePage";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[tawper:app-error]", { message: error.message, digest: error.digest });
  }, [error]);

  return (
    <StatePage
      icon={<AlertTriangle size={22} />}
      kicker="Falha temporária"
      title="Esta seção encontrou um problema"
      description="Seus dados salvos continuam seguros. Tente recarregar esta seção ou retorne para Meu Dia."
      referenceId={error.digest}
      actions={
        <>
          <Button variant="primary" size="sm" onClick={() => reset()}>
            <RotateCcw size={14} /> Tentar novamente
          </Button>
          <Link href="/meu-dia">
            <Button variant="outline" size="sm">
              <Home size={14} /> Voltar para Meu Dia
            </Button>
          </Link>
        </>
      }
    />
  );
}
