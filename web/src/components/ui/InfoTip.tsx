"use client";

import { Info } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { metricaTexto, valoresMetricas, type MetricaId } from "@/lib/metricas";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/** Só uma explicação aberta por vez. */
let current: { id: string; close: () => void } | null = null;

const stop = (e: SyntheticEvent) => e.stopPropagation();
const GAP = 6;
const EDGE = 8;

/**
 * O "i" que explica como um indicador é calculado: abre ao passar o mouse, no toque e pelo teclado.
 * `motivos` são os fatos daquele cliente (por que ELE está em risco); `children` troca o ícone por um selo clicável.
 * Não coloque dentro de outro botão: use ao lado (veja `InfoCorner`).
 */
export function InfoTip({ id, motivos, children, className }: { id: MetricaId; motivos?: string[]; children?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const panelId = useId();
  const carteira = useStore((s) => s.config.carteira);
  const goals = useStore((s) => s.config.goals);

  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    pinned.current = false;
    if (current?.id === panelId) current = null;
    setOpen(false);
  }, [panelId]);
  const show = () => {
    window.clearTimeout(timer.current);
    if (current?.id !== panelId) current?.close();
    current = { id: panelId, close };
    setOpen(true);
  };
  const later = (fn: () => void, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(fn, ms);
  };
  // O mouse passa do ícone para o quadro sem fechar no caminho.
  const leave = () => {
    if (!pinned.current) later(close, 180);
  };

  useEffect(() => close, [close]);

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => t instanceof Node && (button.current?.contains(t) || panel.current?.contains(t));
    const down = (e: PointerEvent) => {
      if (!inside(e.target)) close();
    };
    // Na captura: o Esc fecha só a explicação, não a janela que estiver por baixo.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    const scroll = (e: Event) => {
      if (!inside(e.target)) close();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close]);

  // Mede depois de desenhar: abre embaixo, ou em cima quando não cabe, sempre dentro da tela.
  useLayoutEffect(() => {
    const el = panel.current;
    const at = button.current?.getBoundingClientRect();
    if (!open || !el || !at) return;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.min(Math.max(EDGE, at.left + at.width / 2 - width / 2), window.innerWidth - width - EDGE);
    const below = at.bottom + GAP;
    const top = below + height <= window.innerHeight - EDGE ? below : Math.max(EDGE, at.top - GAP - height);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.visibility = "visible";
  }, [open]);

  const m = metricaTexto(id, open ? valoresMetricas({ carteira, goals }) : undefined);

  return (
    <>
      <button
        ref={button}
        type="button"
        data-metrica={id}
        aria-label={`Como é calculado: ${m.titulo}`}
        aria-expanded={open}
        aria-describedby={open ? panelId : undefined}
        onPointerEnter={(e) => e.pointerType === "mouse" && later(show, 120)}
        onPointerLeave={(e) => e.pointerType === "mouse" && leave()}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && show()}
        onBlur={(e) => e.relatedTarget && !panel.current?.contains(e.relatedTarget) && close()}
        onPointerDown={stop}
        onMouseDown={stop}
        onKeyDown={stop}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open && pinned.current) return close();
          pinned.current = true;
          show();
        }}
        className={cn(
          "relative inline-flex shrink-0 cursor-help items-center gap-1 rounded-full align-middle normal-case outline-none focus-visible:ring-2 focus-visible:ring-navy-3/50",
          // Área de toque maior que o desenho.
          "after:absolute after:-inset-1.5 after:content-['']",
          !children && "size-[15px] justify-center text-muted/80 hover:text-navy-3",
          className,
        )}
      >
        {children}
        <Info size={children ? 11 : 14} aria-hidden />
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={panelId}
            role="group"
            aria-label={`Como é calculado: ${m.titulo}`}
            style={{ visibility: "hidden", left: 0, top: 0 }}
            onPointerEnter={() => window.clearTimeout(timer.current)}
            onPointerLeave={(e) => e.pointerType === "mouse" && leave()}
            onPointerDown={stop}
            onMouseDown={stop}
            onClick={stop}
            onKeyDown={stop}
            className="scrollbar-thin fixed z-[210] max-h-[70dvh] w-[min(320px,calc(100vw-16px))] cursor-default overflow-y-auto rounded-[8px] border border-line bg-white p-3.5 text-left text-[12.5px] leading-snug font-normal tracking-normal whitespace-normal text-ink normal-case shadow-pop select-text"
          >
            <div className="text-[13.5px] font-semibold">{m.titulo}</div>
            <p className="mt-0.5 text-muted">{m.oque}</p>
            {Boolean(motivos?.length) && (
              <div className="mt-2.5 rounded-[6px] bg-brand-soft/60 px-2.5 py-2">
                <div className="font-semibold text-brand">Neste cliente</div>
                <ul className="mt-0.5 space-y-0.5">
                  {motivos!.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-2.5 font-semibold">Como é calculado</div>
            <ul className="mt-1 space-y-1">
              {m.como.map((x) => (
                <li key={x} className="flex gap-2">
                  <span aria-hidden className="mt-[7px] size-1 shrink-0 rounded-full bg-navy-3" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
            {m.nota && <p className="mt-2 text-muted">{m.nota}</p>}
            {/* Em outra aba: quem está no meio de um cadastro não perde o que digitou. */}
            <a href={`/ajuda#${m.artigo}`} target="_blank" rel="noopener" className="mt-2.5 inline-block font-semibold text-navy-3 hover:underline">
              Ver na Ajuda
            </a>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Cartão que é um botão inteiro: o "i" fica por cima, no canto, e não dentro do botão. */
export function InfoCorner({ id, children, className }: { id?: MetricaId; children: ReactNode; className?: string }) {
  if (!id) return <>{children}</>;
  return (
    <div className="relative grid min-w-0">
      {children}
      <InfoTip id={id} className={cn("absolute! top-2.5 right-2.5", className)} />
    </div>
  );
}
