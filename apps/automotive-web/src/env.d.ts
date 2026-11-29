import type { AuthenticatedAdmin } from "./lib/admin-auth";

declare global {
  namespace App {
    interface Locals {
      admin?: AuthenticatedAdmin;
    }
  }
}

export {};
