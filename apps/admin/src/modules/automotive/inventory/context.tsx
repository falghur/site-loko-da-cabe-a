import { createContext, useContext } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Identity, Organization } from "../../../lib/auth-api";
import { inventoryApi } from "./api";
import { can } from "./navigation";

export const InventoryContext = createContext<{ user: Identity; organization: Organization; setDirty: (dirty: boolean) => void } | null>(null);
export function useInventory() {
  const context = useContext(InventoryContext);
  if (!context) throw Error("Contexto de estoque indisponível.");
  const { user, organization } = context;
  const cache = useQueryClient();
  const key = ["inventory", user.id, organization.id] as const;
  const api = inventoryApi(organization.id, user.csrf);
  const allowed = (permission: string) => can(organization, permission);
  const categories = useQuery({
    queryKey: [...key, "categories"], queryFn: ({ signal }) => api.categories(signal),
    enabled: allowed("catalog.read"), staleTime: 60_000,
  });
  return { api, key, user, organization, allowed, categories, setDirty: context.setDirty, invalidate: () => cache.invalidateQueries({ queryKey: key }) };
}
