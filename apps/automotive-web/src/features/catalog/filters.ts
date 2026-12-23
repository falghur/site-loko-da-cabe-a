export const bodyTypeOptions = {
  sedan: "Sedã", hatch: "Hatch", perua: "Perua", suv: "SUV", picape: "Picape",
  cupe: "Cupê", conversivel: "Conversível", minivan: "Minivan", van: "Van", utilitario: "Utilitário",
};
export const statusOptions = { available: "Disponíveis", reserved: "Reservados", sold: "Vendidos" };
export const sortOptions = { availability: "Disponibilidade", recent: "Mais recentes", "price-asc": "Menor preço", "price-desc": "Maior preço" };

function cents(value: string): string | undefined {
  if (!/^\d{1,13}(?:[,.]\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(/[,.]/);
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? String(amount) : undefined;
}

export const pageSizes = ["12", "24", "48"];

export function catalogFilters(query: URLSearchParams) {
  const search = query.get("search")?.trim().slice(0, 100) ?? "";
  const brand = query.get("brand")?.trim().slice(0, 100) ?? "";
  const model = query.get("model")?.trim().slice(0, 100) ?? "";
  const onsite=query.get("onsite")==="true"?"true":"", reduced=query.get("reduced")==="true"?"true":"",newly=query.get("newly")==="true"?"true":"",collection=query.get("collection")||"";
  const fuel=query.get("fuel")||"",transmission=query.get("transmission")||"";
  const category = query.get("category") ?? "";
  const bodyType = query.get("bodyType") ?? "";
  const status = query.get("status") ?? "";
  const sort = query.get("sort") || "availability";
  const min = query.get("min")?.trim() ?? "";
  const max = query.get("max")?.trim() ?? "";
  const size = query.get("pageSize") ?? "";
  const pageSize = pageSizes.includes(size) ? size : pageSizes[0];
  const rawPage = query.get("page") ?? "1";
  const page = /^\d{1,5}$/.test(rawPage) ? Number(rawPage) : 0;
  const minPrice = min ? cents(min) : undefined;
  const maxPrice = max ? cents(max) : undefined;
  const invalid = (category !== "" && !/^[a-z][a-z_]{1,31}$/.test(category)) ||
    (bodyType !== "" && !Object.hasOwn(bodyTypeOptions, bodyType)) ||
    (status !== "" && !Object.hasOwn(statusOptions, status)) || !Object.hasOwn(sortOptions, sort) ||
    (min !== "" && minPrice === undefined) || (max !== "" && maxPrice === undefined) ||
    (minPrice !== undefined && maxPrice !== undefined && BigInt(minPrice) > BigInt(maxPrice)) ||
    page < 1 || page > 10_000;
  const values = { search, brand, model, category, fuel, transmission, onsite,reduced,newly,collection, bodyType, status, sort, min, max };
  const params = { search, brand, model, category, fuel, transmission, onsite,reduced,newly,collection, bodyType, status, sort, minPrice, maxPrice, page: String(page), pageSize };
  const api = Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return { values, api, invalid, page, active: Object.entries(values).some(([key, value]) => key !== "sort" && value !== "") };
}
