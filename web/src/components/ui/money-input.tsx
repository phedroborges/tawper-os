"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/primitives";
import { formatMoneyInput, parseMoneyInput } from "@/lib/money-input";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "inputMode"> & {
  value?: number | null;
  onInvalidChange: (invalid: boolean) => void;
  onValueChange: (value: number | null) => void;
};

/**
 * Campo de dinheiro em pt-BR ("49.999,99"). Enquanto a pessoa digita, o texto fica como ela escreveu
 * (a vírgula não some); ao sair do campo, volta a mostrar o valor formatado.
 */
export function MoneyInput({ value, onValueChange, onInvalidChange, onFocus, onBlur, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const invalid = !!draft?.trim() && parseMoneyInput(draft) === null;
  return (
    <>
      <Input
        {...rest}
        inputMode="decimal"
        aria-invalid={invalid}
        aria-describedby={invalid ? id : rest["aria-describedby"]}
        value={draft ?? formatMoneyInput(value)}
        onFocus={(e) => {
          setDraft((old) => old ?? formatMoneyInput(value));
          onFocus?.(e);
        }}
        onChange={(e) => {
          const text = e.target.value;
          const parsed = parseMoneyInput(text);
          const bad = !!text.trim() && parsed === null;
          setDraft(text);
          onInvalidChange(bad);
          if (!bad) onValueChange(parsed);
        }}
        onBlur={(e) => {
          if (!invalid) setDraft(null);
          onBlur?.(e);
        }}
      />
      {invalid && <span id={id} role="alert" className="block text-xs text-brand">Use reais sem sinal e vírgula para centavos. Exemplo 49.999,99.</span>}
    </>
  );
}
