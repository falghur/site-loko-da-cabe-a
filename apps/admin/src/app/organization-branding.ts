type OrganizationBrand = { light: string; dark: string };

const organizations: Record<string, OrganizationBrand> = {
  "guara motors": { light: "/branding/guara-motors-light.webp", dark: "/branding/guara-motors-dark.webp" },
  "automotive smoke": { light: "/branding/guara-motors-light.webp", dark: "/branding/guara-motors-dark.webp" },
  "shen zhen tao": { light: "/branding/shen-zhen-tao-light.webp", dark: "/branding/shen-zhen-tao-dark.webp" },
  "martial arts smoke": { light: "/branding/shen-zhen-tao-light.webp", dark: "/branding/shen-zhen-tao-dark.webp" },
};

export function organizationBrand(name: string | undefined, theme: "light" | "dark") {
  const brand = name ? organizations[name.trim().toLocaleLowerCase("pt-BR")] : undefined;
  return brand?.[theme];
}
