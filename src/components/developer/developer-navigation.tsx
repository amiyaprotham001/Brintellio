"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ChartNoAxesColumnIncreasing, Code2, KeyRound, Webhook } from "lucide-react";
import { cn } from "@/lib/utils";

const sections = [
  { label: "Overview", href: "/app/developer", icon: Code2 },
  { label: "API documentation", href: "/app/developer/docs", icon: BookOpen },
  { label: "API keys", href: "/app/developer/api-keys", icon: KeyRound, planned: true },
  { label: "Usage", href: "/app/developer/usage", icon: ChartNoAxesColumnIncreasing, planned: true },
  { label: "Webhooks", href: "/app/developer/webhooks", icon: Webhook, planned: true },
];

export function DeveloperNavigation() {
  const pathname = usePathname();
  return <nav aria-label="Developer portal" className="mb-7 overflow-x-auto border-b border-border"><ul className="flex min-w-max gap-1">{sections.map(({ label, href, icon: Icon, planned }) => {
    const active = !planned && pathname === href;
    return <li key={href}><Link href={href} aria-current={active ? "page" : undefined} className={cn("flex min-h-[var(--control-height-lg)] items-center gap-2 border-b-2 px-3 text-sm transition-colors", active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}><Icon aria-hidden="true" className="size-4 shrink-0" />{label}{planned && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">Planned</span>}</Link></li>;
  })}</ul></nav>;
}
