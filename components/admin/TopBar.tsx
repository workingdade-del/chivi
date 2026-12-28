"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const TITLES: { match: (p: string) => boolean; title: string; sub: string }[] = [
  { match: (p) => p === "/admin", title: "Dashboard", sub: "Aperçu du service" },
  { match: (p) => /^\/admin\/orders\/[^/]+$/.test(p), title: "Détail commande", sub: "Suivi et affectation" },
  { match: (p) => p.startsWith("/admin/orders"), title: "Commandes", sub: "Toutes les commandes" },
  { match: (p) => p.startsWith("/admin/conversations"), title: "Conversations", sub: "WhatsApp — IA et prises en main manuelles" },
  { match: (p) => p.startsWith("/admin/drivers"), title: "Livreurs", sub: "Disponibilité et courses en temps réel" },
  { match: (p) => p.startsWith("/admin/menu"), title: "Gestion du menu", sub: "Activer, désactiver et tarifer les plats" },
  { match: (p) => p.startsWith("/admin/stocks"), title: "Stocks", sub: "Inventaire, alertes et mouvements" },
  { match: (p) => p.startsWith("/admin/marketing"), title: "Marketing", sub: "Newsletter et notifications clients" },
  { match: (p) => p.startsWith("/admin/reports"), title: "Rapport financier", sub: "Revenus, coûts et marges" },
  { match: (p) => p.startsWith("/admin/bilan"), title: "Bilan annuel", sub: "Loyverse et plateforme CHIVI" },
  { match: (p) => /^\/admin\/clients\/[^/]+$/.test(p), title: "Fiche client", sub: "Historique et dépenses" },
  { match: (p) => p.startsWith("/admin/clients"), title: "Clients", sub: "Profils créés automatiquement via WhatsApp" },
];

export function TopBar({ initialPaused = false }: { initialPaused?: boolean }) {
  const pathname = usePathname();
  const { title, sub } = TITLES.find((t) => t.match(pathname)) ?? TITLES[0];
  const [isPaused, setIsPaused] = useState(initialPaused);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`system-settings-topbar:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "system_settings" },
        (payload) => setIsPaused((payload.new as { is_paused: boolean }).is_paused)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div className="flex-none h-[66px] border-b border-[#e6dcc6] flex items-center justify-between gap-2 px-3 md:px-7 print:hidden">
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("chivi:admin-menu"))}
        className="md:hidden flex-none w-11 h-11 rounded-xl bg-white border border-[#e6dcc6] flex items-center justify-center text-maroon"
        aria-label="Ouvrir le menu"
      >
        <Menu size={22} />
      </button>
      <div className="min-w-0 mr-auto">
        <div className="font-display text-xl text-maroon uppercase tracking-wide leading-none">{title}</div>
        <div className="text-xs text-[#9a8b78] mt-[3px]">{sub}</div>
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden md:flex items-center gap-2 bg-white border border-[#e6dcc6] rounded-full px-3.5 py-2 text-[#8a7f6e] text-sm w-[230px]">
          <Search size={15} strokeWidth={2} />
          Rechercher…
        </div>
        {isPaused ? (
          <div className="flex items-center gap-1.5 bg-[rgba(231,50,35,.14)] rounded-full px-3.5 py-2 text-[#c0392b] text-[12.5px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-chilli animate-pulse" />
            Service en pause
          </div>
        ) : (
          <div className="flex items-center gap-1.5 bg-status-green-bg rounded-full px-3.5 py-2 text-status-green-deep text-[12.5px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-status-green animate-pulse" />
            Service ouvert
          </div>
        )}
      </div>
    </div>
  );
}
