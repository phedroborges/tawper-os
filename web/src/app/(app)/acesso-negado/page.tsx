import Link from "next/link";
import { Home, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { StatePage } from "@/components/ui/StatePage";

export default function AcessoNegadoPage() {
  return (
    <StatePage
      icon={<ShieldAlert size={22} />}
      kicker="403 · Acesso restrito"
      title="Você não tem permissão para acessar esta área"
      description="Este recurso é exclusivo para perfis com permissão de gestão ou administração, ou pertence a outra carteira comercial."
      actions={
        <Link href="/meu-dia">
          <Button variant="primary" size="sm">
            <Home size={14} /> Voltar para Meu Dia
          </Button>
        </Link>
      }
    />
  );
}
