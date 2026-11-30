export function parseStoreMoney(value) {
  const raw = value.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!raw) throw new Error('Informe um valor em reais.');
  let whole;
  let decimal = '';
  if (raw.includes(',')) {
    if (!/^\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?$|^\d+(?:,\d{1,2})?$/.test(raw)) {
      throw new Error('Use o formato brasileiro, por exemplo 1.299,99.');
    }
    [whole, decimal = ''] = raw.replaceAll('.', '').split(',');
  } else if (/^\d+\.\d{1,2}$/.test(raw)) {
    [whole, decimal = ''] = raw.split('.');
  } else if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(raw)) {
    whole = raw.replaceAll('.', '');
  } else {
    throw new Error('Use o formato brasileiro, por exemplo 1.299,99.');
  }
  const cents = BigInt(whole) * 100n + BigInt(decimal.padEnd(2, '0') || '0');
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Valor acima do limite permitido.');
  return Number(cents);
}

export function formatStoreMoneyInput(cents) {
  if (cents === null || cents === undefined || cents === '') return '';
  const amount = BigInt(cents);
  return `${(amount / 100n).toLocaleString('pt-BR')},${String(amount % 100n).padStart(2, '0')}`;
}
