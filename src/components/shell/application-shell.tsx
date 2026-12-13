"use client";

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ChevronRight,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  UserRound,
} from "lucide-react";
import { applicationNavigationGroups } from "./application-navigation";
import { GlobalSearch } from "./global-search";
import { NotificationCenter } from "./notification-center";
import { signOut } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { notifyError } from "@/components/ui/notifications";
import { cn } from "@/lib/utils";

export type ShellAccountProfile = { email: string | null; emailVerified: boolean; fullName: string };
const ShellAccountProfileContext = createContext<ShellAccountProfile | null>(null);
const ShellAccountProfileSetterContext = createContext<Dispatch<SetStateAction<ShellAccountProfile | null>> | null>(null);

export function useShellAccountProfile() {
  return useContext(ShellAccountProfileContext);
}

export function useUpdateShellAccountName() {
  const setProfile = useContext(ShellAccountProfileSetterContext);
  return (fullName: string) => setProfile?.((profile) => profile ? { ...profile, fullName } : profile);
}
function Brand({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href="/app"
      onClick={onNavigate}
      aria-label={collapsed ? "Brintellio overview" : undefined}
      className={cn("flex min-h-[var(--control-height-lg)] min-w-0 items-center gap-3 rounded-md", collapsed && "justify-center")}
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary font-editorial text-xl font-semibold text-primary-foreground">
        B
      </span>
      {!collapsed && (
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-tight tracking-tight">Brintellio</span>
          <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground">Think Smart. Know More.</span>
        </span>
      )}
    </Link>
  );
}

function Sidebar({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("flex h-20 shrink-0 items-center px-5", collapsed && "px-3")}>
        <Brand collapsed={collapsed} onNavigate={onNavigate} />
      </div>
      <div className="mx-5 border-t border-border" />
      <nav aria-label="Main navigation" className="min-h-0 flex-1 overscroll-contain overflow-y-auto px-3 py-6">
        <div className="space-y-6">
          {applicationNavigationGroups.map(({ label: groupLabel, items }, groupIndex) => (
            <section key={groupLabel} aria-labelledby={`application-nav-group-${groupIndex}`}>
              <h2 id={`application-nav-group-${groupIndex}`} className={cn("px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground", collapsed && "sr-only")}>
                {groupLabel}
              </h2>
              <ul className="space-y-1">
                {items.map(({ href, label, icon: Icon, availability }) => {
                  const active = availability === "available" && Boolean(href) && (href === pathname || (href !== "/app" && pathname.startsWith(`${href}/`)));
                  const itemClassName = cn(
                    "flex h-control-lg w-full items-center gap-3 rounded-md px-3 text-left text-sm font-medium transition-[color,background-color,transform] duration-fast ease-brand hover:translate-x-px motion-reduce:transition-none motion-reduce:translate-x-0",
                    active ? "bg-primary/10 font-semibold text-primary before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary" : "text-muted-foreground",
                    collapsed && "justify-center px-0",
                  );
                  if (availability === "available" && href) {
                    const link = (
                      <Link
                        href={href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        aria-label={collapsed ? label : undefined}
                        className={cn(itemClassName, "relative", !active && "hover:bg-secondary hover:text-foreground")}
                      >
                        <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.8} />
                        {!collapsed && <span>{label}</span>}
                      </Link>
                    );
                    return (
                      <li key={label}>
                        {collapsed ? (
                          <Tooltip>
                            <TooltipTrigger asChild>{link}</TooltipTrigger>
                            <TooltipContent side="right">{label}</TooltipContent>
                          </Tooltip>
                        ) : link}
                      </li>
                    );
                  }
                  return (
                    <li key={label}>
                      <button
                        type="button"
                        disabled
                        aria-label={`${label}, planned`}
                        title={collapsed ? `${label} is planned` : undefined}
                        className={cn(itemClassName, "cursor-not-allowed opacity-65")}
                      >
                        <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.8} />
                        {!collapsed && (
                          <>
                            <span className="min-w-0 flex-1">{label}</span>
                            <span className="shrink-0 text-[10px] font-medium text-muted-foreground">Planned</span>
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </nav>
      {!collapsed && (
        <div className="mx-5 border-t border-border py-5">
          <p className="text-xs font-medium text-foreground">A little more clarity.</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Your tools will appear here as they become available.</p>
        </div>
      )}
    </div>
  );
}

function ThemeMenu() {
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Choose theme" className="!h-[44px] !w-[44px]">
          <Sun aria-hidden="true" className="dark:hidden" />
          <Moon aria-hidden="true" className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="light"><Sun aria-hidden="true" className="mr-2 size-4" /> Light</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark"><Moon aria-hidden="true" className="mr-2 size-4" /> Dark</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system"><Monitor aria-hidden="true" className="mr-2 size-4" /> System</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <p className="px-2 pb-1 pt-2 text-[11px] leading-relaxed text-muted-foreground">Saved in this browser, not synced to your account.</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AccountMenu({ userEmail, accountProfile }: { userEmail: string | null; accountProfile: ShellAccountProfile | null }) {
  const fullName = accountProfile?.fullName.trim();
  const email = accountProfile?.email ?? userEmail;

  async function handleSignOut() {
    const result = await signOut();
    if (result.error) notifyError(result.error);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Account menu" className="!h-[44px] !w-[44px] rounded-full border border-border bg-card">
          <UserRound aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Account</DropdownMenuLabel>
        {fullName && <p className="break-words px-2 pt-1 text-sm font-medium">{fullName}</p>}
        {email ? <p className="break-all px-2 pb-2 text-xs leading-relaxed text-muted-foreground">{email}</p> : !fullName ? <p className="break-all px-2 pb-2 text-xs leading-relaxed text-muted-foreground">Signed in to Brintellio</p> : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/app/settings">Profile and settings</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={(event) => { event.preventDefault(); void handleSignOut(); }}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Breadcrumbs() {
  const pathname = usePathname();
  const isOverview = pathname === "/app";
  const segments = pathname.slice("/app".length).split("/").filter(Boolean);
  const currentItem = applicationNavigationGroups
    .flatMap(({ items }) => items)
    .filter((item) => item.availability === "available" && item.href && (pathname === item.href || (item.href !== "/app" && pathname.startsWith(`${item.href}/`))))
    .sort((left, right) => (right.href?.length ?? 0) - (left.href?.length ?? 0))[0];
  const currentIsNested = Boolean(currentItem?.href && currentItem.href !== pathname);
  const nestedSegments = currentIsNested ? pathname.slice(currentItem?.href?.length ?? pathname.length).split("/").filter(Boolean) : [];
  const lastSegment = nestedSegments[nestedSegments.length - 1] ?? "";
  const namedNestedRoutes: Record<string, string> = {
    "api-keys": "API keys",
    docs: "API documentation",
    usage: "Usage",
    webhooks: "Webhooks",
  };
  const recordRouteLabels: Record<string, string> = {
    articles: "Article",
    documents: "Document details",
    library: "Collection details",
    topics: "Topic details",
    workspace: "Project details",
  };
  let decodedLastSegment = lastSegment;
  try {
    decodedLastSegment = decodeURIComponent(lastSegment);
  } catch {
    // Keep the encoded path segment if it is malformed.
  }
  const nestedLabel = namedNestedRoutes[decodedLastSegment]
    ?? recordRouteLabels[currentItem?.href?.slice("/app/".length) ?? ""]
    ?? (/^[\da-f-]{12,}$/i.test(decodedLastSegment) ? "Details" : decodedLastSegment.replace(/[-_]/g, " "));

  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1 overflow-hidden">
      <ol className="flex w-full min-w-0 items-center gap-2 overflow-hidden text-sm">
        <li className="hidden text-muted-foreground sm:block">Brintellio</li>
        <li aria-hidden="true" className="hidden text-muted-foreground/60 sm:block"><ChevronRight className="size-3.5" /></li>
        <li className="shrink-0">{isOverview ? <span aria-current="page" className="font-medium">Overview</span> : <Link href="/app" className="inline-flex min-h-6 items-center rounded-sm text-muted-foreground hover:text-foreground">Overview</Link>}</li>
        {currentItem && currentItem.href !== "/app" && <>
          <li aria-hidden="true" className="shrink-0 text-muted-foreground/60"><ChevronRight className="size-3.5" /></li>
          <li className={cn("min-w-0 truncate", !currentIsNested && "font-medium")}>
            {currentIsNested && currentItem.href ? <Link href={currentItem.href} className="inline-flex min-h-6 min-w-0 max-w-full items-center truncate text-muted-foreground hover:text-foreground">{currentItem.label}</Link> : <span aria-current="page">{currentItem.label}</span>}
          </li>
        </>}
        {currentIsNested && <>
          <li aria-hidden="true" className="shrink-0 text-muted-foreground/60"><ChevronRight className="size-3.5" /></li>
          <li aria-current="page" className="min-w-0 truncate font-medium">{nestedLabel || "Details"}</li>
        </>}
        {!currentItem && segments.length > 0 && <>
          <li aria-hidden="true" className="shrink-0 text-muted-foreground/60"><ChevronRight className="size-3.5" /></li>
          <li aria-current="page" className="min-w-0 truncate font-medium">{decodedLastSegment.replace(/[-_]/g, " ")}</li>
        </>}
      </ol>
    </nav>
  );
}

export function ApplicationShell({ children, player, userEmail = null, accountProfile = null }: { children: ReactNode; player?: ReactNode; userEmail?: string | null; accountProfile?: ShellAccountProfile | null }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [currentAccountProfile, setCurrentAccountProfile] = useState(accountProfile);
  return (
    <ShellAccountProfileContext.Provider value={currentAccountProfile}><ShellAccountProfileSetterContext.Provider value={setCurrentAccountProfile}><div className="flex min-h-dvh bg-background text-foreground lg:h-dvh lg:overflow-hidden">
      <a href="#main-content" className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-background px-4 py-2 text-sm font-medium shadow-popover focus:not-sr-only">Skip to content</a>
      <aside aria-label="Application sidebar" className={cn("hidden h-full min-h-0 shrink-0 border-r border-border bg-card transition-[width] duration-normal ease-brand motion-reduce:transition-none lg:block", collapsed ? "w-[var(--sidebar-collapsed-width)]" : "w-[var(--sidebar-width)]")}>
        <Sidebar collapsed={collapsed} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[var(--header-height)] shrink-0 items-center gap-1 border-b border-border bg-background px-2 sm:gap-2 sm:px-6 lg:static lg:px-8">
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="Open navigation" className="-ml-2 !h-[44px] !w-[44px] shrink-0 lg:hidden"><Menu aria-hidden="true" /></Button></DialogTrigger>
            <DialogContent data-motion="drawer" data-side="left" className="left-0 top-0 h-dvh max-h-none w-[min(20rem,calc(100%-2rem))] max-w-none translate-x-0 translate-y-0 gap-0 rounded-none border-y-0 border-l-0 bg-card p-0">
              <DialogTitle className="sr-only">Main navigation</DialogTitle>
              <DialogDescription className="sr-only">Navigate your Brintellio space.</DialogDescription>
              <Sidebar onNavigate={() => setMobileOpen(false)} />
            </DialogContent>
          </Dialog>
          <Button type="button" variant="ghost" size="icon" className="-ml-2 hidden lg:inline-flex" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          </Button>
          <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-border lg:block" />
          <Breadcrumbs />
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-2">
            <GlobalSearch />
            <NotificationCenter />
            <ThemeMenu />
            <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border sm:block" />
            <AccountMenu userEmail={userEmail} accountProfile={currentAccountProfile} />
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 overflow-x-hidden overscroll-y-contain lg:min-h-0 lg:overflow-y-auto"><div key={pathname} data-motion="page" className="min-h-full w-full">{children}</div></main>
        {player}
      </div>
    </div></ShellAccountProfileSetterContext.Provider></ShellAccountProfileContext.Provider>
  );
}
