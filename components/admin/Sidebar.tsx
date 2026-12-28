"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutGrid, ClipboardList, MessagesSquare, Bike, UtensilsCrossed, BarChart3, Users, Boxes, Receipt, Megaphone, Settings, Wallet, CalendarRange } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useUnreadConversations } from "@/lib/hooks/useUnreadConversations";
import { Button } from "@/components/shared/Button";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutGrid, match: (p: string) => p === "/admin" },
  { href: "/admin/orders", label: "Commandes", icon: ClipboardList, match: (p: string) => p.startsWith("/admin/orders") },
  { href: "/admin/conversations", label: "Conversations", icon: MessagesSquare, match: (p: string) => p.startsWith("/admin/conversations") },
  { href: "/admin/drivers", label: "Livreurs", icon: Bike, match: (p: string) => p.startsWith("/admin/drivers") },
  { href: "/admin/menu", label: "Gestion menu", icon: UtensilsCrossed, match: (p: string) => p.startsWith("/admin/menu") },
  { href: "/admin/expenses", label: "Dépenses", icon: Receipt, match: (p: string) => p.startsWith("/admin/expenses") },
  { href: "/admin/stocks", label: "Stocks", icon: Boxes, match: (p: string) => p.startsWith("/admin/stocks") },
  { href: "/admin/marketing", label: "Marketing", icon: Megaphone, match: (p: string) => p.startsWith("/admin/marketing") },
  { href: "/admin/reports", label: "Rapports", icon: BarChart3, match: (p: string) => p.startsWith("/admin/reports") },
  { href: "/admin/finance", label: "Finance", icon: Wallet, match: (p: string) => p.startsWith("/admin/finance") },
  { href: "/admin/bilan", label: "Bilan annuel", icon: CalendarRange, match: (p: string) => p.startsWith("/admin/bilan") },
  { href: "/admin/clients", label: "Clients", icon: Users, match: (p: string) => p.startsWith("/admin/clients") },
  { href: "/admin/settings", label: "Paramètres", icon: Settings, match: (p: string) => p.startsWith("/admin/settings") },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingCount, setPendingCount] = useState(0);
  const [email, setEmail] = useState("");
  const unreadConversations = useUnreadConversations();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Téléphone : le menu est un tiroir ouvert par le bouton de la barre du haut.
  useEffect(() => {
    const open = () => setMobileOpen(true);
    window.addEventListener("chivi:admin-menu", open);
    return () => window.removeEventListener("chivi:admin-menu", open);
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  useEffect(() => {
    const supabase = createClient();

    async function fetchCount() {
      const { count } = await supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .in("status", ["recue", "en_preparation", "prete"]);
      setPendingCount(count ?? 0);
    }
    fetchCount();

    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));

    const channel = supabase
      .channel(`admin-sidebar-orders:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, fetchCount)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <>
    {mobileOpen && <div className="fixed inset-0 z-40 bg-black/40 md:hidden print:hidden" onClick={() => setMobileOpen(false)} />}
    <div
      className={`${mobileOpen ? "flex" : "hidden"} md:flex print:hidden fixed inset-y-0 left-0 z-50 md:static md:z-auto overflow-y-auto flex-none w-[236px] bg-maroon flex-col p-3.5 box-border`}
    >
      <div className="flex items-center gap-2.5 px-2 pb-5">
        <div
          className="w-[120px] h-9 bg-left bg-contain bg-no-repeat"
          style={{ backgroundImage: "url('/brand_kit/assets/logo/chivi-wordmark-gold.png')" }}
        />
      </div>
      <div className="text-[10px] tracking-[.14em] uppercase text-gold px-3 pb-2">Console admin</div>

      {NAV.map((n) => {
        const active = n.match(pathname);
        const Icon = n.icon;
        const badgeCount = n.href === "/admin/orders" ? pendingCount : n.href === "/admin/conversations" ? unreadConversations : 0;
        return (
          <Link
            key={n.href}
            href={n.href}
            className={`flex items-center gap-3 w-full px-3 py-2.5 mb-[3px] rounded-xl text-sm ${
              active ? "bg-amber text-maroon-deep font-bold" : "text-cream font-semibold"
            }`}
          >
            <Icon size={20} strokeWidth={2} className={active ? "" : "opacity-85"} />
            <span className="flex-1">{n.label}</span>
            {badgeCount > 0 && (
              <span
                className="text-[11px] font-bold min-w-5 h-5 rounded-full flex items-center justify-center px-1.5"
                style={
                  active
                    ? { background: "var(--chivi-maroon-deep)", color: "var(--chivi-gold)" }
                    : { background: "var(--chivi-chilli)", color: "#fff" }
                }
              >
                {badgeCount}
              </span>
            )}
          </Link>
        );
      })}

      <Button
        onClick={handleLogout}
        className="mt-auto bg-black/[.18] rounded-2xl px-3.5 py-3 flex items-center gap-2.5 text-left"
      >
        <div className="w-[38px] h-[38px] flex-none rounded-full bg-amber text-maroon-deep flex items-center justify-center font-mega text-base">
          {email ? email[0].toUpperCase() : "A"}
        </div>
        <div className="min-w-0">
          <div className="text-white font-bold text-[13px] truncate">{email || "Équipe CHIVI"}</div>
          <div className="text-gold text-[11px]">Se déconnecter</div>
        </div>
      </Button>
    </div>
    </>
  );
}
