import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { ApiError } from "./lib/auth-api";
import { sessionKey } from "./lib/session-cache";
import { App } from "./app/app";
import "./styles/admin.css";
import "./styles/inventory.css";
import "./styles/foundation.css";
import "./styles/navigation.css";
import "./styles/workspace.css";

const root = document.getElementById("root");
if (!root) throw new Error("Elemento raiz da administração ausente.");

document.documentElement.dataset.theme = localStorage.getItem("admin-theme") === "dark" ? "dark" : "light";
function checkSession(error: unknown) {
  if (error instanceof ApiError && [401, 403].includes(error.status)) {
    void client.invalidateQueries({ queryKey: sessionKey });
  }
}
const client = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false, gcTime: 0 } },
  queryCache: new QueryCache({ onError: (error, query) => {
    if (query.queryKey[0] === "inventory") checkSession(error);
  } }),
  mutationCache: new MutationCache({ onError: checkSession }),
});
const router = createBrowserRouter([{ path: "*", element: <App /> }]);

createRoot(root).render(
  <QueryClientProvider client={client}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
