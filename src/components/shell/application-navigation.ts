import { Compass, FolderKanban, LayoutDashboard, LibraryBig, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type NavigationItem = { label: string; href: string };
type NavigationGroup = NavigationItem & { icon: LucideIcon; children: NavigationItem[] };

export const applicationNavigationGroups: NavigationGroup[] = [
  { label: "Home", href: "/app", icon: LayoutDashboard, children: [] },
  { label: "Discover", href: "/app/discover", icon: Compass, children: [
    { label: "Digest", href: "/app/digest" },
    { label: "Sources", href: "/app/sources" },
  ] },
  { label: "Research", href: "/app/research", icon: Search, children: [
    { label: "Verify", href: "/app/verify" },
    { label: "Assistant", href: "/app/assistant" },
    { label: "Translate", href: "/app/translate" },
  ] },
  { label: "Library", href: "/app/library", icon: LibraryBig, children: [
    { label: "Documents", href: "/app/documents" },
    { label: "Listen", href: "/app/listen" },
    { label: "Notes & highlights", href: "/app/notes" },
  ] },
  { label: "Workspace", href: "/app/workspace", icon: FolderKanban, children: [
    { label: "Alerts", href: "/app/alerts" },
  ] },
];

export const applicationUtilityNavigation: (NavigationItem & { menuLabel: string; planned?: boolean })[] = [
  { label: "Settings", menuLabel: "Profile and settings", href: "/app/settings" },
  { label: "Developer", menuLabel: "Developer and API", href: "/app/developer", planned: true },
];

const contextualRoutes = [
  { prefix: "/app/articles/", label: "Article", parent: "/app/discover" },
  { prefix: "/app/topics/", label: "Topic", parent: "/app/discover" },
  { prefix: "/app/documents/", label: "Document details", parent: "/app/documents" },
  { prefix: "/app/library/collections/", label: "Collection details", parent: "/app/library" },
  { prefix: "/app/workspace/projects/", label: "Project details", parent: "/app/workspace" },
  { prefix: "/app/developer/api-keys", label: "API keys", parent: "/app/developer" },
  { prefix: "/app/developer/docs", label: "Documentation", parent: "/app/developer" },
  { prefix: "/app/developer/usage", label: "Usage", parent: "/app/developer" },
  { prefix: "/app/developer/webhooks", label: "Webhooks", parent: "/app/developer" },
];

export function getNavigationContext(pathname: string) {
  const detail = contextualRoutes.find(({ prefix }) => pathname.startsWith(prefix));
  const target = detail?.parent ?? pathname;
  for (const group of applicationNavigationGroups) {
    const item = [group, ...group.children].find(({ href }) => target === href || (href !== "/app" && target.startsWith(`${href}/`)));
    if (item) return { group, item, detail: detail?.label ?? null };
  }
  const item = applicationUtilityNavigation.find(({ href }) => target === href || target.startsWith(`${href}/`));
  return item ? { group: null, item, detail: detail?.label ?? null } : null;
}
