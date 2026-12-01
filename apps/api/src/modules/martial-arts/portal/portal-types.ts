import type { z } from "zod";
import type { portalAccessGrant } from "./contracts.js";

export type PortalGrant = z.infer<typeof portalAccessGrant>;

