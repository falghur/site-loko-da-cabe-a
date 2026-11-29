import { z } from "zod";

const organization = z.object({
  id: z.uuid(), name: z.string(), role: z.string(), kind: z.enum(["automotive", "martial_arts"]).nullable(), automotiveAccess: z.boolean(), permissions: z.array(z.string()).default([]),
});
const identity = z.object({
  id: z.uuid(), name: z.string(), email: z.string(), platformAdmin: z.boolean().default(false), organization: organization.nullable(), csrf: z.string(),
});

export type Organization = z.infer<typeof organization>;
export type Identity = z.infer<typeof identity>;

export class ApiError extends Error {
  constructor(readonly status: number, message = "Solicitação ao painel rejeitada.", readonly fields: string[] = []) {
    super(message);
  }
}

export async function adminRequest(path: string, options: RequestInit = {}) {
  const response = await fetch(path, {
    ...options, credentials: "same-origin", cache: "no-store", redirect: "error",
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const parsed = z.object({ erro: z.string(), fields: z.array(z.string()).optional() }).safeParse(body);
    throw new ApiError(response.status, parsed.data?.erro, parsed.data?.fields);
  }
  return response;
}

const request = (path: string, options?: RequestInit) => adminRequest(`/auth/${path}`, options);

function post(csrf: string, body: object = {}): RequestInit {
  return {
    method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: JSON.stringify(body),
  };
}

export const authApi = {
  async login(email: string, password: string) {
    const { csrf } = z.object({ csrf: z.string() }).parse(await (await request("challenge")).json());
    await request("login", post(csrf, { email, password }));
  },
  async session(signal: AbortSignal) {
    try {
      const user = identity.parse(await (await request("me", { signal })).json());
      const organizations = z.array(organization).parse(await (await request("organizations", { signal })).json());
      const selected = organizations.find(({ id }) => id === user.organization?.id) ?? null;
      return { user: { ...user, organization: selected }, organizations };
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  async select(organizationId: string, csrf: string) {
    await request("organization/select", post(csrf, { organizationId }));
  },
  async logout(csrf: string) {
    await request("logout", post(csrf));
  },
};
