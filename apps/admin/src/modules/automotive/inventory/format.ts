export function parsePrice(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(text)) throw Error("Informe o valor em reais, por exemplo 89.900,00.");
  const [units, cents = ""] = text.replaceAll(".", "").split(",");
  const exact = BigInt(units) * 100n + BigInt(cents.padEnd(2, "0"));
  if (exact > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("Valor acima do limite permitido.");
  return Number(exact);
}

const grouping = new Intl.NumberFormat("pt-BR");
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function formatPrice(cents: number | null, symbol = true) {
  if (cents === null) return symbol ? "—" : "";
  const exact = BigInt(cents);
  const whole = exact / 100n;
  const decimal = String(exact % 100n).padStart(2, "0");
  return symbol ? currency.formatToParts(whole).map((part) => part.type === "fraction" ? decimal : part.value).join("")
    : grouping.format(whole) + "," + decimal;
}
export const date = (value: string | null) => value ? new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short",
}).format(new Date(value)) : "—";
