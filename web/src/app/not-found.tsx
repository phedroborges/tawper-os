import Link from "next/link";
import { Compass, Home } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { StatePage } from "@/components/ui/StatePage";

export default function NotFoundPage() {
  return (
    <main className="min-h-screen bg-paper">
      <StatePage
        icon={<Compass size={22} />}
        kicker="404 · Página não encontrada"
        title="Este endereço não existe no Tawper OS"
        description="O link pode estar desatualizado ou o registro foi movido. Volte para sua tela inicial para continuar."
        actions={
          <Link href="/meu-dia">
            <Button variant="primary" size="sm">
              <Home size={14} /> Voltar para Meu Dia
            </Button>
          </Link>
        }
      />
    </main>
  );
}
