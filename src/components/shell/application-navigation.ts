import {
  BadgeCheck,
  Bell,
  Compass,
  FileText,
  Globe,
  Headphones,
  Languages,
  LayoutDashboard,
  LibraryBig,
  NotebookPen,
  Newspaper,
  Search,
  Settings,
  Sparkles,
  UsersRound,
  Code2,
  type LucideIcon,
} from "lucide-react";

type NavigationItem = {
  label: string;
  href?: string;
  icon: LucideIcon;
  availability: "available" | "planned";
};

type NavigationGroup = {
  label: string;
  items: NavigationItem[];
};

export const applicationNavigationGroups: NavigationGroup[] = [
  {
    label: "Your space",
    items: [{ label: "Overview", href: "/app", icon: LayoutDashboard, availability: "available" }],
  },
  {
    label: "Intelligence",
    items: [
      { label: "Discover", href: "/app/discover", icon: Compass, availability: "available" },
      { label: "Digest", href: "/app/digest", icon: Newspaper, availability: "available" },
      { label: "Research", href: "/app/research", icon: Search, availability: "available" },
      { label: "Verify", href: "/app/verify", icon: BadgeCheck, availability: "available" },
      { label: "AI Assistant", href: "/app/assistant", icon: Sparkles, availability: "available" },
      { label: "Translate", href: "/app/translate", icon: Languages, availability: "available" },
    ],
  },
  {
    label: "Knowledge",
    items: [
      { label: "Sources", href: "/app/sources", icon: Globe, availability: "available" },
      { label: "Documents", href: "/app/documents", icon: FileText, availability: "available" },
      { label: "Listen", href: "/app/listen", icon: Headphones, availability: "available" },
      { label: "Library", href: "/app/library", icon: LibraryBig, availability: "available" },
      { label: "Notes & Highlights", href: "/app/notes", icon: NotebookPen, availability: "available" },
    ],
  },
  {
    label: "Workspace",
    items: [
      { label: "Alerts", href: "/app/alerts", icon: Bell, availability: "available" },
      { label: "Workspace", href: "/app/workspace", icon: UsersRound, availability: "available" },
      { label: "Developer", href: "/app/developer", icon: Code2, availability: "available" },
      { label: "Settings", href: "/app/settings", icon: Settings, availability: "available" },
    ],
  },
];
