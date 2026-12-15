"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";

// Logo vetorial original (SVG): nítida em qualquer tamanho.
// A proporção vem do próprio desenho; a altura é calculada pela largura.
const LOGO_RATIO = 398.67 / 1553.95;

export function BrandLogo({
  width = 293,
  className,
  priority = false,
}: {
  width?: number;
  /** Mantido por compatibilidade; a altura segue a proporção da logo. */
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  const height = Math.round(width * LOGO_RATIO);
  return (
    <>
      <Image
        src="/brand/tawper-logo.svg"
        alt="Tawper"
        width={width}
        height={height}
        unoptimized
        className={cn("dark:hidden", className)}
        priority={priority}
      />
      <Image
        src="/brand/tawper-logo-white.svg"
        alt="Tawper"
        width={width}
        height={height}
        unoptimized
        className={cn("hidden dark:block", className)}
        priority={priority}
      />
    </>
  );
}
