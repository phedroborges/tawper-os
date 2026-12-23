"use client";

import { ImageOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Empty } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/dates";
import type { Photo } from "@/lib/types";

const src = (photo: Photo) => `/api/fotos/${photo.id}`;
const altOf = (photo: Photo) => photo.description || photo.caption || "Foto enviada pelo WhatsApp";

/** Fotos da ficha do cliente. `photos` fica vazio até carregar; `error` traz a mensagem quando falha. */
export function useCompanyPhotos(companyId: string) {
  const [state, setState] = useState<{ photos?: Photo[]; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let off = false;
    fetch(`/api/empresas/${companyId}/fotos`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { photos?: Photo[]; error?: string };
        if (!res.ok || !body.photos) throw new Error(body.error);
        return body.photos;
      })
      .then((photos) => !off && setState({ photos }))
      .catch((cause) => !off && setState({ error: (cause instanceof Error && cause.message) || "Não foi possível carregar as fotos." }));
    return () => {
      off = true;
    };
  }, [companyId, attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

/** Miniatura que abre a foto inteira em outra aba. */
export function PhotoThumb({ photo, className }: { photo: Photo; className?: string }) {
  return (
    <a href={src(photo)} target="_blank" rel="noreferrer" className={className} title="Abrir a foto inteira">
      {/* eslint-disable-next-line @next/next/no-img-element -- arquivo privado, servido com a sessão da pessoa */}
      <img src={src(photo)} alt={altOf(photo)} loading="lazy" className="size-full object-cover" />
    </a>
  );
}

export function PhotosTab({ photos, error, retry }: ReturnType<typeof useCompanyPhotos>) {
  if (error)
    return (
      <Empty icon={<ImageOff size={20} />} title="As fotos não carregaram" text={error} action={<Button size="sm" variant="outline" onClick={retry}>Tentar de novo</Button>} />
    );
  if (!photos) return <div className="px-4 py-8 text-center text-[13px] text-muted">Carregando fotos…</div>;
  if (!photos.length) return <Empty icon={<ImageOff size={20} />} title="Nenhuma foto ainda" text="Mande a foto para o WhatsApp da Tawper dizendo o nome do cliente. Ela aparece aqui." />;
  return (
    <ul className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
      {photos.map((photo) => (
        <li key={photo.id} className="overflow-hidden rounded-[6px] border border-line">
          <PhotoThumb photo={photo} className="block aspect-[4/3] bg-soft" />
          <div className="space-y-1 p-3 text-[12.5px]">
            {photo.caption && <p className="font-medium text-ink">{photo.caption}</p>}
            <p className="leading-relaxed text-ink/75">{photo.description || "A IA não conseguiu descrever esta foto."}</p>
            <p className="text-[11px] text-muted">
              {photo.senderName} · {fmtDateTime(photo.sentAt)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
