"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/primitives";
import { formatMoneyInput, parseMoneyInput } from "@/lib/money-input";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "inputMode"> & {
  value?: number | null;
  onValueChange: (value: number | null) => void;
};

/**
 * Campo de dinheiro em pt-BR ("49.999,99"). Enquanto a pessoa digita, o texto fica como ela escreveu
 * (a vírgula não some); ao sair do campo, volta a mostrar o valor formatado.
 */
export function MoneyInput({ value, onValueChange, onFocus, onBlur, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      {...rest}
      inputMode="decimal"
      value={draft ?? formatMoneyInput(value)}
      onFocus={(e) => {
        setDraft(formatMoneyInput(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        const text = e.target.value.replace(/[^\d.,R$\s]/g, "");
        setDraft(text);
        onValueChange(parseMoneyInput(text));
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
    />
  );
}
