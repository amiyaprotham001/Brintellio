export const publicNavigation = [
  { label: "Features", href: "/features" },
  { label: "Pricing", href: "/pricing" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
] as const;

export const publicFooterGroups = [
  { label: "Explore", links: publicNavigation },
  { label: "Legal drafts", links: [{ label: "Privacy outline", href: "/privacy" }, { label: "Terms outline", href: "/terms" }] },
  { label: "Your account", links: [{ label: "Sign in", href: "/login" }, { label: "Create account", href: "/register" }] },
] as const;
