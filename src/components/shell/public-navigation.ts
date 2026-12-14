export const publicNavigation = [
  { label: "Features", href: "/features" },
  { label: "Pricing", href: "/pricing" },
  { label: "About", href: "/about" },
] as const;

export const publicFooterGroups = [
  { label: "Explore", links: [...publicNavigation, { label: "Contact", href: "/contact" }] },
  { label: "Legal", links: [{ label: "Privacy status", href: "/privacy" }, { label: "Terms status", href: "/terms" }] },
  { label: "Your account", links: [{ label: "Sign in", href: "/login" }, { label: "Registration status", href: "/register" }] },
] as const;
