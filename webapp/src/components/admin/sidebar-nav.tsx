"use client";

import { useEffect, useRef } from "react";
import {
  BadgeCheck,
  BarChart3,
  Bell,
  Building2,
  Crown,
  Download,
  FileText,
  Flag,
  KeyRound,
  LayoutGrid,
  Link2,
  Megaphone,
  Package,
  Plug,
  ScrollText,
  Send,
  Settings,
  Star,
  Users,
  Wallet,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

import type { AdminNavGroup } from "@/lib/admin/nav";
import { adminStrings } from "@/lib/admin/strings";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  dashboard: BarChart3,
  analytics: TrendingUp,
  users: Users,
  companies: Building2,
  companyClaims: KeyRound,
  jobs: FileText,
  reviews: Star,
  reports: Flag,
  verification: BadgeCheck,
  categories: LayoutGrid,
  telegram: Send,
  import: Download,
  invite: Link2,
  products: Package,
  blog: ScrollText,
  wallet: Wallet,
  orders: Package,
  subscriptions: Crown,
  broadcast: Megaphone,
  settings: Settings,
  integrations: Plug,
  audit: Bell,
};

/**
 * Admin sidebar navigation (client — needs the active pathname). Always ink,
 * volt accent on the active item, regardless of the site theme.
 *
 * `strip` is the phone form: one swipeable row of every section, no group
 * headings — the full column above the content filled the first screen of
 * every admin page. The active item is scrolled into view on arrival.
 */
export function SidebarNav({
  groups,
  variant = "column",
}: {
  groups: AdminNavGroup[];
  variant?: "column" | "strip";
}) {
  const pathname = usePathname();
  const activeRef = useRef<HTMLAnchorElement>(null);
  const strip = variant === "strip";

  useEffect(() => {
    if (strip)
      activeRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [strip, pathname]);

  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);

  if (strip) {
    const items = groups.flatMap((g) => g.items.filter((i) => i.enabled));
    return (
      <nav aria-label={adminStrings.nav.label}>
        <ul className="flex w-max gap-1">
          {items.map((item) => {
            const Icon = ICONS[item.key] ?? FileText;
            const active = isActive(item.href);
            return (
              <li key={item.key}>
                <Link
                  ref={active ? activeRef : undefined}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-2 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors",
                    active
                      ? "bg-[#c7fb00] text-[#0a0a0a]"
                      : "text-[#d4d4cf] hover:bg-[#1f1f1d] hover:text-[#f3f3f1]",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label={adminStrings.nav.label} className="flex flex-col gap-5">
      {groups.map((group) => {
        const visibleItems = group.items.filter((item) => item.enabled);
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.label}>
            <p className="px-3 text-[11px] font-semibold tracking-widest text-[#8a8a84] uppercase">
              {group.label}
            </p>
            <ul className="mt-1.5 space-y-0.5">
              {visibleItems.map((item) => {
                const Icon = ICONS[item.key] ?? FileText;
                const active = isActive(item.href);
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-[#c7fb00] text-[#0a0a0a]"
                          : "text-[#d4d4cf] hover:bg-[#1f1f1d] hover:text-[#f3f3f1]",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
