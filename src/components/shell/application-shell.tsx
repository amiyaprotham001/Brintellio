"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import Link from "next/link";
import { unstable_rethrow, usePathname, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ChevronRight,
  ChevronDown,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  UserRound,
} from "lucide-react";
import { applicationNavigationGroups, applicationUtilityNavigation, getNavigationContext } from "./application-navigation";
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
  const context = getNavigationContext(pathname);
  const navId = useId();
  const [expansion, setExpansion] = useState<{ pathname: string; values: Record<string, boolean> }>({ pathname, values: {} });
  const values = expansion.pathname === pathname ? expansion.values : {};

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("flex h-20 shrink-0 items-center px-5", collapsed && "px-3")}>
        <Brand collapsed={collapsed} onNavigate={onNavigate} />
      </div>
      <div className="mx-5 border-t border-border" />
      <nav aria-label="Main navigation" className="min-h-0 flex-1 overscroll-contain overflow-y-auto px-3 py-6">
        <ul className="space-y-1">
          {applicationNavigationGroups.map(({ label, href, icon: Icon, children }) => {
            const activeGroup = context?.group?.href === href;
            const activeItem = context?.item.href === href;
            const expanded = values[href] ?? activeGroup;
            const childId = `${navId}-${label.toLowerCase()}`;
            const link = <Link href={href} onClick={onNavigate} data-active-group={activeGroup || undefined}
              aria-current={activeItem ? (pathname === href ? "page" : "location") : (collapsed || !expanded) && activeGroup ? "location" : undefined}
              aria-label={collapsed ? label : undefined}
              className={cn("relative flex h-control-lg min-w-0 flex-1 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors hover:bg-secondary hover:text-foreground", activeGroup ? "bg-primary/10 font-semibold text-primary before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary" : "text-muted-foreground", collapsed && "justify-center px-0")}
            ><Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.8} />{!collapsed && <span className="min-w-0 truncate">{label}</span>}</Link>;
            return <li key={href}>
              <div className="flex min-w-0 items-center">
                {collapsed ? <Tooltip><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right">{label}</TooltipContent></Tooltip> : link}
                {!collapsed && children.length > 0 && <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`${expanded ? "Collapse" : "Expand"} ${label} navigation`} aria-expanded={expanded} aria-controls={childId} onClick={() => setExpansion({ pathname, values: { ...values, [href]: !expanded } })}>{expanded ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}</Button>}
              </div>
              {!collapsed && children.length > 0 && <ul id={childId} hidden={!expanded} className="ml-5 border-l border-border pl-3">
                {children.map((child) => {
                  const active = context?.item.href === child.href;
                  return <li key={child.href}><Link href={child.href} onClick={onNavigate} aria-current={active ? (pathname === child.href ? "page" : "location") : undefined} className={cn("flex min-h-[var(--control-height-lg)] items-center rounded-md px-3 text-sm transition-colors hover:bg-secondary hover:text-foreground", active ? "font-semibold text-primary underline decoration-primary/50 underline-offset-4" : "text-muted-foreground")}>{child.label}</Link></li>;
                })}
              </ul>}
            </li>;
          })}
        </ul>
      </nav>
      {!collapsed && (
        <div className="mx-5 border-t border-border py-5">
          <p className="text-xs font-medium text-foreground">A little more clarity.</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Availability varies by service.</p>
        </div>
      )}
    </div>
  );
}

function ThemeMenu() {
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Choose theme" className="!h-[44px] !w-[44px]">
              <Sun aria-hidden="true" className="dark:hidden" />
              <Moon aria-hidden="true" className="hidden dark:block" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Choose theme</TooltipContent>
      </Tooltip>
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

function AccountMenu({ userEmail, accountProfile, signingOut, onSignOut, open, onOpenChange }: { userEmail: string | null; accountProfile: ShellAccountProfile | null; signingOut: boolean; onSignOut: () => void; open: boolean; onOpenChange: (open: boolean) => void }) {
  const fullName = accountProfile?.fullName.trim();
  const email = accountProfile?.email ?? userEmail;

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Account menu" className="!h-[44px] !w-[44px] rounded-full border border-border bg-card">
              <UserRound aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Account menu</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Account</DropdownMenuLabel>
        {fullName && <p className="break-words px-2 pt-1 text-sm font-medium">{fullName}</p>}
        {email ? <p className="break-all px-2 pb-2 text-xs leading-relaxed text-muted-foreground">{email}</p> : !fullName ? <p className="break-all px-2 pb-2 text-xs leading-relaxed text-muted-foreground">Signed in to Brintellio</p> : null}
        <DropdownMenuSeparator />
        {applicationUtilityNavigation.map(({ href, menuLabel, planned }) => <DropdownMenuItem key={href} asChild><Link href={href}>{menuLabel}{planned && <span className="ml-auto text-xs text-muted-foreground">Planned</span>}</Link></DropdownMenuItem>)}
        <DropdownMenuItem disabled={signingOut} onSelect={(event) => { event.preventDefault(); onSignOut(); }}>{signingOut ? "Signing out..." : "Sign out"}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Breadcrumbs() {
  const pathname = usePathname();
  const context = getNavigationContext(pathname);
  const isHome = pathname === "/app";
  const groupParent = context?.group && context.group.href !== context.item.href ? context.group : null;
  const isNested = Boolean(context?.detail || (context && pathname !== context.item.href));

  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1 overflow-hidden">
      <ol className="flex w-full min-w-0 items-center gap-2 overflow-hidden text-sm">
        {isHome ? <li aria-current="page" className="min-w-0 truncate font-medium">Home</li> : <>
          <li className="hidden shrink-0 sm:block"><Link href="/app" className="rounded-sm text-muted-foreground hover:text-foreground">Home</Link></li>
          <li aria-hidden="true" className="hidden shrink-0 text-muted-foreground/60 sm:block"><ChevronRight className="size-3.5" /></li>
          {groupParent && <><li className="hidden min-w-0 truncate md:block"><Link href={groupParent.href} className="text-muted-foreground hover:text-foreground">{groupParent.label}</Link></li><li aria-hidden="true" className="hidden shrink-0 text-muted-foreground/60 md:block"><ChevronRight className="size-3.5" /></li></>}
          {context && <li className={cn("min-w-0 truncate", isNested && "hidden sm:block")}>{isNested ? <Link href={context.item.href} className="text-muted-foreground hover:text-foreground">{context.item.label}</Link> : <span aria-current="page" className="font-medium">{context.item.label}</span>}</li>}
          {isNested && <><li aria-hidden="true" className="hidden shrink-0 text-muted-foreground/60 sm:block"><ChevronRight className="size-3.5" /></li><li aria-current="page" className="min-w-0 truncate font-medium">{context?.detail ?? "Details"}</li></>}
          {!context && <li aria-current="page" className="min-w-0 truncate font-medium">Workspace</li>}
        </>}
      </ol>
    </nav>
  );
}

export function ApplicationShell({ children, player, userEmail = null, accountProfile = null }: { children: ReactNode; player?: ReactNode; userEmail?: string | null; accountProfile?: ShellAccountProfile | null }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const route = `${pathname}?${searchParams.toString()}`;
  const [hydrated, setHydrated] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavigation, setMobileNavigation] = useState({ route, open: false });
  const mobileOpen = mobileNavigation.route === route && mobileNavigation.open;
  const desktopSidebarRef = useRef<HTMLElement>(null);
  const [currentAccountProfile, setCurrentAccountProfile] = useState(accountProfile);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const signOutPending = useRef(false);

  async function handleSignOut() {
    if (signOutPending.current) return;
    signOutPending.current = true;
    setSigningOut(true);
    setSignOutError(null);
    try {
      const result = await signOut();
      if (result.error) {
        setAccountMenuOpen(false);
        setSignOutError(result.error);
        notifyError(result.error);
      }
    } catch (error) {
      unstable_rethrow(error);
      const message = "Sign out could not be completed. Please try again.";
      setAccountMenuOpen(false);
      setSignOutError(message);
      notifyError(message);
    } finally {
      signOutPending.current = false;
      setSigningOut(false);
    }
  }
  useEffect(() => {
    setMobileNavigation({ route, open: false });
    setHydrated(true);
  }, [route]);
  useEffect(() => {
    const desktop = window.matchMedia?.("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileNavigation((current) => ({ ...current, open: false }));
    };
    desktop?.addEventListener?.("change", onChange);
    return () => desktop?.removeEventListener?.("change", onChange);
  }, []);
  const setMobileOpen = (open: boolean) => setMobileNavigation({ route, open });
  return (
    <ShellAccountProfileContext.Provider value={currentAccountProfile}><ShellAccountProfileSetterContext.Provider value={setCurrentAccountProfile}><div className="flex min-h-dvh bg-background text-foreground lg:h-dvh lg:overflow-hidden">
      <a href="#main-content" className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-background px-4 py-2 text-sm font-medium shadow-popover focus:not-sr-only">Skip to content</a>
      <aside ref={desktopSidebarRef} aria-label="Application sidebar" className={cn("hidden h-full min-h-0 shrink-0 border-r border-border bg-card transition-[width] duration-normal ease-brand motion-reduce:transition-none lg:block", collapsed ? "w-[var(--sidebar-collapsed-width)]" : "w-[var(--sidebar-width)]")}>
        <Sidebar collapsed={collapsed} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[var(--header-height)] shrink-0 items-center gap-1 border-b border-border bg-background px-2 sm:gap-2 sm:px-6 lg:static lg:px-8">
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="Open navigation" disabled={!hydrated} className="-ml-2 !h-[44px] !w-[44px] shrink-0 lg:hidden"><Menu aria-hidden="true" /></Button></DialogTrigger>
            <DialogContent data-motion="drawer" data-side="left" onCloseAutoFocus={(event) => {
              if (window.matchMedia?.("(min-width: 1024px)").matches) {
                event.preventDefault();
                const target = desktopSidebarRef.current?.querySelector<HTMLElement>("[data-active-group='true']") ?? desktopSidebarRef.current?.querySelector<HTMLElement>("nav a");
                target?.focus();
              }
            }} className="left-0 top-0 h-dvh max-h-none w-[min(20rem,calc(100%-2rem))] max-w-none translate-x-0 translate-y-0 gap-0 rounded-none border-y-0 border-l-0 bg-card p-0">
              <DialogTitle className="sr-only">Main navigation</DialogTitle>
              <DialogDescription className="sr-only">Navigate your Brintellio space.</DialogDescription>
              <Sidebar onNavigate={() => setMobileOpen(false)} />
            </DialogContent>
          </Dialog>
          <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" className="-ml-2 hidden lg:inline-flex" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          </Button></TooltipTrigger><TooltipContent>{collapsed ? "Expand sidebar" : "Collapse sidebar"}</TooltipContent></Tooltip>
          <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-border lg:block" />
          <Breadcrumbs />
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-2">
            <GlobalSearch />
            <NotificationCenter />
            <ThemeMenu />
            <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border sm:block" />
            <AccountMenu userEmail={userEmail} accountProfile={currentAccountProfile} signingOut={signingOut} onSignOut={() => void handleSignOut()} open={accountMenuOpen} onOpenChange={setAccountMenuOpen} />
          </div>
        </header>
        {signOutError && <p role="alert" className="mx-2 my-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive sm:mx-6 lg:mx-8">{signOutError}</p>}
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 overflow-x-hidden overscroll-y-contain lg:min-h-0 lg:overflow-y-auto"><div key={pathname} data-motion="page" className="min-h-full w-full">{children}</div></main>
        {player}
      </div>
    </div></ShellAccountProfileSetterContext.Provider></ShellAccountProfileContext.Provider>
  );
}
