import type { InputHTMLAttributes } from 'react';
import { formatStoreMoneyInput, parseStoreMoney } from './store-money-core.mjs';
export { formatStoreMoneyInput, parseStoreMoney };

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'defaultValue'> & {
  cents?: string | number | null;
  defaultValue?: string;
};

export function StoreMoneyInput({ cents, defaultValue, onBlur, ...props }: MoneyInputProps) {
  return <input {...props} type="text" inputMode="decimal" defaultValue={
    cents === undefined ? defaultValue : formatStoreMoneyInput(cents)
  } onBlur={event => {
    onBlur?.(event);
    const raw = event.currentTarget.value.trim();
    if (raw) {
      try { event.currentTarget.value = formatStoreMoneyInput(parseStoreMoney(raw)); }
      catch { /* O campo preserva a digitação para que o formulário mostre o erro. */ }
    }
  }}/>;
}
