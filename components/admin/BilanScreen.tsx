"use client";

import { useState } from "react";
import Link from "next/link";
import { formatFcfa } from "@/lib/format";
import type { BilanData, EtatMois, ParSource } from "@/lib/bilan";

const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const MOIS_COURTS = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const ETATS: Record<EtatMois, string> = {
  complet: "complet",
  partiel: "partiel",
  en_cours: "en cours",
  non_enregistre: "non enregistré",
  aucune_donnee: "aucune vente enregistrée",
  avant_ouverture: "avant l'ouverture",
  a_venir: "à venir",
};
const PAIEMENTS: Record<string, string> = {
  cash_livraison: "Espèces à la livraison",
  momo_livraison: "Mobile Money à la livraison",
  momo_avance: "Mobile Money d'avance",
};
const CATEGORIES: Record<string, string> = {
  ingredients: "Ingrédients",
  emballage: "Emballage",
  transport: "Transport",
  personnel: "Personnel",
  autre: "Autre",
};

const COULEUR_LOYVERSE = "#e8b94a";
const COULEUR_PLATEFORME = "#7C0000";
const HACHURES = "repeating-linear-gradient(45deg,#d9d2c4 0 5px,#efeae0 5px 10px)";
const ND = "non disponible";

const fcfa = (v: number | null | undefined) => (v === null || v === undefined ? ND : formatFcfa(Math.round(v)));
const nb = (v: number | null | undefined) => (v === null || v === undefined ? ND : v.toLocaleString("fr-FR"));
const sansEmoji = (s: string) => s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "").trim();
const plus = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

function dateLongue(d: string, avecAnnee = false): string {
  const [a, m, j] = d.split("-").map(Number);
  return `${j === 1 ? "1er" : j} ${MOIS[m - 1].toLowerCase()}${avecAnnee ? ` ${a}` : ""}`;
}

interface Famille {
  famille: string;
  quantite: number;
  ventes: number;
}
function parFamille(lignes: { famille: string; quantite: number; ventes_nettes: number }[]): Famille[] {
  const m = new Map<string, Famille>();
  for (const l of lignes) {
    const f = m.get(l.famille) ?? { famille: l.famille, quantite: 0, ventes: 0 };
    f.quantite += Number(l.quantite);
    f.ventes += Number(l.ventes_nettes);
    m.set(l.famille, f);
  }
  return [...m.values()].sort((a, b) => b.ventes - a.ventes);
}
function parPlat(lignes: BilanData["plats_plateforme"]) {
  const m = new Map<string, { plat: string; quantite: number; ventes_nettes: number }>();
  for (const l of lignes) {
    const p = m.get(l.plat) ?? { plat: l.plat, quantite: 0, ventes_nettes: 0 };
    p.quantite += Number(l.quantite);
    p.ventes_nettes += Number(l.ventes_nettes);
    m.set(l.plat, p);
  }
  return [...m.values()].sort((a, b) => b.ventes_nettes - a.ventes_nettes);
}

const CARTE = "bg-white border border-[#ece2cd] rounded-2xl p-4 md:p-5 print:break-inside-avoid";

function Section({ titre, note, children }: { titre: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={`${CARTE} mt-4`}>
      <h2 className="font-bold text-lg text-ink">{titre}</h2>
      {note && <p className="text-sm text-[#8a7f6e] mt-0.5">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Tableau({ entetes, lignes, vide }: { entetes: string[]; lignes: React.ReactNode[][]; vide?: string }) {
  if (lignes.length === 0) return <p className="text-base text-[#8a7f6e]">{vide ?? "Non disponible."}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[15px]">
        <thead>
          <tr className="text-left text-sm text-[#8a7f6e] border-b border-[#efe6d3]">
            {entetes.map((e, i) => (
              <th key={e} className={`py-2 font-semibold ${i ? "text-right pl-3" : "pr-3"}`}>
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={i} className="border-b border-[#f5efe1] last:border-0">
              {l.map((c, j) => (
                <td key={j} className={`py-2 ${j ? "text-right pl-3" : "pr-3 font-semibold text-ink"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Legende({ grise }: { grise?: boolean }) {
  const items = [
    { nom: "Loyverse", fond: COULEUR_LOYVERSE },
    { nom: "Plateforme CHIVI", fond: COULEUR_PLATEFORME },
    ...(grise ? [{ nom: "Non enregistré", fond: HACHURES }] : []),
  ];
  return (
    <div className="flex flex-wrap gap-4 mb-3 text-sm text-ink">
      {items.map((i) => (
        <span key={i.nom} className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded" style={{ background: i.fond }} />
          {i.nom}
        </span>
      ))}
    </div>
  );
}

function Barres({ points }: { points: { label: string; loyverse: number | null; plateforme: number | null; grise?: boolean }[] }) {
  const max = Math.max(1, ...points.map((p) => (p.loyverse ?? 0) + (p.plateforme ?? 0)));
  return (
    <div className="flex items-end gap-1 md:gap-2 h-[190px]">
      {points.map((p) => (
        <div
          key={p.label}
          className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1"
          title={p.grise ? `${p.label} : non enregistré` : `${p.label} : ${fcfa(plus(p.loyverse, p.plateforme))}`}
        >
          <div className="w-full max-w-[40px] flex flex-col justify-end">
            {p.grise ? (
              <div className="rounded-t" style={{ height: 150, background: HACHURES }} />
            ) : (
              <>
                {p.plateforme ? <div style={{ height: (p.plateforme / max) * 150, background: COULEUR_PLATEFORME }} /> : null}
                {p.loyverse ? <div style={{ height: (p.loyverse / max) * 150, background: COULEUR_LOYVERSE }} /> : null}
              </>
            )}
          </div>
          <span className="text-xs md:text-sm text-[#6d6358]">{p.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Détail par source sous un chiffre clé. */
function detail(v: ParSource): string {
  const parts: string[] = [];
  if (v.loyverse !== null) parts.push(`Loyverse ${fcfa(v.loyverse)}`);
  if (v.plateforme !== null) parts.push(`plateforme ${fcfa(v.plateforme)}`);
  return parts.join(" · ");
}

export function BilanScreen({ bilan, annees }: { bilan: BilanData; annees: number[] }) {
  const [onglet, setOnglet] = useState<"familles" | "articles">("familles");
  const [moisPlats, setMoisPlats] = useState(0); // 0 = toute la période plateforme

  const t = bilan.totaux;
  const r = bilan.reglages;
  const vide = !bilan.a_loyverse && !bilan.a_plateforme;
  const moisDebut = MOIS[Number(r.date_debut_plateforme.slice(5, 7)) - 1].toLowerCase();
  const depuis = `depuis ${moisDebut}`;
  const bandeau = [
    r.loyverse_debut && r.loyverse_fin ? `Du ${dateLongue(r.loyverse_debut)} au ${dateLongue(r.loyverse_fin)} : données Loyverse.` : null,
    `Depuis ${moisDebut} : plateforme CHIVI.`,
  ]
    .filter(Boolean)
    .join(" ");
  const margePct = t.marge_brute.total !== null && t.base_marge.total ? Math.round((t.marge_brute.total / t.base_marge.total) * 100) : null;
  const noteMarge = `Coûts non saisis avant le ${dateLongue(r.date_cout_fiable)} : la marge porte uniquement sur la période fiable${
    t.couverture_cout_plateforme_pct !== null ? ` (${t.couverture_cout_plateforme_pct} % des ventes plateforme ont un coût connu)` : ""
  }.`;

  const cartes: { titre: string; valeur: string; sous?: string }[] = [
    { titre: "Ventes nettes", valeur: fcfa(t.ventes_nettes.total), sous: detail(t.ventes_nettes) },
    { titre: "Ventes brutes", valeur: fcfa(t.ventes_brutes.total), sous: detail(t.ventes_brutes) },
    { titre: "Remises", valeur: fcfa(t.remises.total), sous: detail(t.remises) },
    {
      titre: "Remboursements",
      valeur: fcfa(t.remboursements.total),
      sous: t.remboursements.total !== null ? "Loyverse uniquement" : "non enregistrés par la plateforme",
    },
    { titre: "Coût des marchandises", valeur: t.cout_marchandises.total === null ? "coûts non saisis" : fcfa(t.cout_marchandises.total), sous: "période fiable" },
    {
      titre: "Marge brute",
      valeur: t.marge_brute.total === null ? "coûts non saisis" : fcfa(t.marge_brute.total),
      sous: margePct !== null ? `${margePct} % de la période fiable` : undefined,
    },
    { titre: "Dépenses", valeur: fcfa(t.depenses), sous: t.depenses_credit ? `dont payées à crédit : ${fcfa(t.depenses_credit)}` : depuis },
    { titre: "Bénéfice net", valeur: fcfa(t.benefice_net), sous: `ventes moins dépenses, ${depuis}` },
    { titre: "Jours d'activité", valeur: nb(t.jours_activite), sous: t.moyenne_jour !== null ? `${fcfa(t.moyenne_jour)} par jour en moyenne` : undefined },
    { titre: "Commandes", valeur: nb(t.commandes), sous: `${depuis} (Loyverse ne fournit pas les reçus)` },
    {
      titre: "Meilleur jour",
      valeur: t.meilleur_jour ? fcfa(t.meilleur_jour.ventes_nettes) : ND,
      sous: t.meilleur_jour ? `${dateLongue(t.meilleur_jour.date, true)} (${t.meilleur_jour.source === "loyverse" ? "Loyverse" : "plateforme"})` : undefined,
    },
    {
      titre: "Meilleur mois",
      valeur: t.meilleur_mois ? fcfa(t.meilleur_mois.ventes_nettes) : ND,
      sous: t.meilleur_mois ? MOIS[t.meilleur_mois.mois - 1] : undefined,
    },
  ];

  const platsFiltres = bilan.plats_plateforme.filter((p) => moisPlats === 0 || p.mois === moisPlats);
  const famillesLv = parFamille(bilan.articles_loyverse);
  const famillesPf = parFamille(platsFiltres);
  const platsPf = parPlat(platsFiltres);
  const moisAvecPlats = [...new Set(bilan.plats_plateforme.map((p) => p.mois))];
  const zonesConnues = bilan.zones.some((z) => z.zone !== null);
  const sourceMois = (m: BilanData["mois"][number]) => (m.loyverse !== null ? "Loyverse" : m.plateforme !== null ? "Plateforme" : "—");

  function exporter() {
    const cellule = (v: string | number | null) => {
      if (v === null) return ND;
      let s = String(v);
      // Les noms viennent de WhatsApp : jamais interprétés comme formule par Excel.
      if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const out: (string | number | null)[][] = [];
    const bloc = (titre: string, entetes: string[], lignes: (string | number | null)[][]) => {
      out.push([titre], entetes, ...lignes, []);
    };

    out.push([`Bilan annuel CHIVI ${bilan.annee}`], [bandeau], []);
    bloc(
      "Chiffres clés (FCFA)",
      ["Indicateur", "Loyverse", "Plateforme", "Total"],
      [
        ...(
          [
            ["Ventes brutes", t.ventes_brutes],
            ["Remises", t.remises],
            ["Remboursements", t.remboursements],
            ["Ventes nettes", t.ventes_nettes],
            ["Coût des marchandises (période fiable)", t.cout_marchandises],
            ["Marge brute (période fiable)", t.marge_brute],
          ] as const
        ).map(([nom, v]) => [nom, v.loyverse, v.plateforme, v.total]),
        ["Dépenses", null, t.depenses, t.depenses],
        ["dont payées à crédit", null, t.depenses_credit, t.depenses_credit],
        ["Bénéfice net", null, t.benefice_net, t.benefice_net],
        ["Jours d'activité", null, null, t.jours_activite],
        ["Commandes", null, t.commandes, t.commandes],
      ]
    );
    bloc(
      "Par mois",
      ["Mois", "État", "Loyverse", "Plateforme", "Commandes", "Dépenses"],
      bilan.mois.map((m) => [MOIS[m.mois - 1], ETATS[m.etat], m.loyverse, m.plateforme, m.commandes, m.depenses])
    );
    if (bilan.jours_non_enregistres.length) {
      bloc("Jours non enregistrés", ["Date", "État"], bilan.jours_non_enregistres.map((d) => [d, "non enregistré"]));
    }
    bloc(
      "Par jour de la semaine",
      ["Jour", "Loyverse", "Plateforme", "Jours d'activité"],
      bilan.jours_semaine.map((j) => [JOURS[j.jour - 1], j.loyverse, j.plateforme, j.jours_activite])
    );
    bloc("Familles Loyverse (cumul de la période)", ["Famille", "Quantité", "Ventes nettes"], famillesLv.map((f) => [f.famille, f.quantite, f.ventes]));
    bloc(
      "Plats Loyverse (cumul de la période)",
      ["Article", "Famille", "Quantité", "Ventes nettes"],
      bilan.articles_loyverse.map((a) => [sansEmoji(a.article), a.famille, Number(a.quantite), a.ventes_nettes])
    );
    bloc(
      "Plats plateforme par mois",
      ["Mois", "Plat", "Famille", "Quantité", "Ventes nettes"],
      bilan.plats_plateforme.map((p) => [MOIS[p.mois - 1], sansEmoji(p.plat), p.famille, p.quantite, p.ventes_nettes])
    );
    if (bilan.clients) {
      const c = bilan.clients;
      bloc(
        `Clients (${depuis})`,
        ["Indicateur", "Valeur"],
        [
          ["Clients actifs", c.actifs],
          ["Nouveaux", c.nouveaux],
          ["Revenus au moins 2 fois", c.fideles],
          ["Panier moyen", c.panier_moyen],
          ["Commandes par client", c.frequence],
        ]
      );
      bloc("Top 10 clients", ["Client", "Commandes", "Montant"], (c.top ?? []).map((x) => [sansEmoji(x.nom), x.commandes, x.montant]));
    }
    bloc(`Zones (${depuis})`, ["Zone", "Commandes", "Ventes nettes"], bilan.zones.map((z) => [z.zone ?? "Non renseignée", z.commandes, z.ventes_nettes]));
    bloc(`Paiements (${depuis})`, ["Mode", "Commandes", "Ventes nettes"], bilan.paiements.map((p) => [PAIEMENTS[p.mode] ?? p.mode, p.commandes, p.ventes_nettes]));
    bloc("Heures (commandes prises en direct)", ["Heure", "Commandes", "Ventes nettes"], bilan.heures.map((h) => [`${h.heure} h`, h.commandes, h.ventes_nettes]));
    bloc(`Dépenses par catégorie (${depuis})`, ["Catégorie", "Montant"], bilan.depenses_categories.map((d) => [CATEGORIES[d.categorie] ?? d.categorie, d.montant]));

    // BOM + point-virgule : ouverture directe dans Excel en français.
    const csv = "﻿" + out.map((l) => l.map(cellule).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `bilan-chivi-${bilan.annee}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const bouton = "px-4 py-2.5 rounded-full text-sm font-bold";

  return (
    <div className="max-w-5xl [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
      <div className="hidden print:block text-2xl font-bold text-maroon mb-2">CHIVI — Bilan annuel {bilan.annee}</div>

      <div className="rounded-2xl bg-[#fff3cf] border border-[#eccf7a] px-4 py-3 text-base font-semibold text-maroon">{bandeau}</div>

      <div className="flex flex-wrap items-center justify-between gap-3 mt-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[#8a7f6e]">Année</span>
          {annees.map((a) => (
            <Link
              key={a}
              href={`/admin/bilan?annee=${a}`}
              className={`${bouton} ${a === bilan.annee ? "bg-maroon text-gold" : "bg-white border border-[#e2d6bd] text-maroon"}`}
            >
              {a}
            </Link>
          ))}
        </div>
        {!vide && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => window.print()} className={`${bouton} bg-white border border-[#e2d6bd] text-maroon`}>
              Imprimer / PDF
            </button>
            <button type="button" onClick={exporter} className={`${bouton} bg-amber text-maroon-deep`}>
              Exporter Excel/CSV
            </button>
          </div>
        )}
      </div>

      {!r.loyverse_debut && bilan.annee === 2026 && (
        <p className="mt-3 rounded-2xl bg-white border border-chilli px-4 py-3 text-base text-ink">
          L&apos;historique Loyverse n&apos;est pas encore importé : les chiffres de février à juillet manquent.
        </p>
      )}

      {vide ? (
        <div className={`${CARTE} mt-4 text-base text-ink`}>Aucune donnée pour l&apos;année {bilan.annee}.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
            {cartes.map((c) => (
              <div key={c.titre} className={CARTE}>
                <div className="text-sm font-semibold text-[#8a7f6e]">{c.titre}</div>
                <div className={`font-mega mt-1 ${c.valeur === ND || c.valeur === "coûts non saisis" ? "text-lg text-[#9a8b78]" : "text-2xl text-maroon"}`}>
                  {c.valeur}
                </div>
                {c.sous && <div className="text-[13px] text-[#8a7f6e] mt-1">{c.sous}</div>}
              </div>
            ))}
          </div>
          <p className="text-sm text-[#8a7f6e] mt-2">{noteMarge}</p>

          <Section titre="Ventes nettes par mois">
            <Legende grise={bilan.mois.some((m) => m.etat === "non_enregistre") || bilan.jours_non_enregistres.length > 0} />
            <Barres
              points={bilan.mois.map((m) => ({
                label: MOIS_COURTS[m.mois - 1],
                loyverse: m.loyverse,
                plateforme: m.plateforme,
                grise: m.etat === "non_enregistre",
              }))}
            />
            {bilan.jours_non_enregistres.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {bilan.jours_non_enregistres.map((d) => (
                  <span key={d} className="text-sm font-semibold text-ink rounded-full px-3 py-1" style={{ background: HACHURES }}>
                    {dateLongue(d)} : non enregistré
                  </span>
                ))}
              </div>
            )}
            <div className="mt-4">
              <Tableau
                entetes={["Mois", "Ventes nettes", "Source", "État"]}
                lignes={bilan.mois.map((m) => [MOIS[m.mois - 1], fcfa(plus(m.loyverse, m.plateforme)), sourceMois(m), ETATS[m.etat]])}
              />
            </div>
          </Section>

          <Section titre="Ventes par jour de la semaine">
            <Legende />
            <Barres points={bilan.jours_semaine.map((j) => ({ label: JOURS[j.jour - 1].slice(0, 3), loyverse: j.loyverse, plateforme: j.plateforme }))} />
            <div className="mt-4">
              <Tableau
                entetes={["Jour", "Ventes nettes", "Jours d'activité"]}
                lignes={bilan.jours_semaine.map((j) => [JOURS[j.jour - 1], fcfa(plus(j.loyverse, j.plateforme)), nb(j.jours_activite)])}
              />
            </div>
          </Section>

          <Section titre="Plats" note="Loyverse ne fournit qu'un cumul sur toute la période : pas de détail par mois.">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3 print:hidden">
              <div className="flex gap-2">
                {(["familles", "articles"] as const).map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setOnglet(o)}
                    className={`${bouton} ${onglet === o ? "bg-maroon text-gold" : "bg-[#faf4e8] text-[#6d6358]"}`}
                  >
                    {o === "familles" ? "Familles" : "Articles"}
                  </button>
                ))}
              </div>
              <label className="text-sm font-semibold text-[#8a7f6e] flex items-center gap-2">
                Mois (plateforme)
                <select
                  value={moisPlats}
                  onChange={(e) => setMoisPlats(Number(e.target.value))}
                  className="border-2 border-[#e6dcc4] rounded-xl px-3 py-2 text-base text-ink bg-white"
                >
                  <option value={0}>Toute la période</option>
                  {moisAvecPlats.map((m) => (
                    <option key={m} value={m}>
                      {MOIS[m - 1]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {(["familles", "articles"] as const).map((o) => (
              <div key={o} className={`${onglet === o ? "grid" : "hidden print:grid"} md:grid-cols-2 print:grid-cols-2 gap-5 mb-2`}>
                <div>
                  <h3 className="font-bold text-base mb-1" style={{ color: "#8a6410" }}>
                    Loyverse · cumul de la période
                  </h3>
                  <Tableau
                    entetes={[o === "familles" ? "Famille" : "Article", "Qté", "Ventes nettes"]}
                    lignes={
                      o === "familles"
                        ? famillesLv.map((f) => [f.famille, nb(f.quantite), fcfa(f.ventes)])
                        : bilan.articles_loyverse.map((a) => [sansEmoji(a.article), nb(Number(a.quantite)), fcfa(a.ventes_nettes)])
                    }
                  />
                </div>
                <div>
                  <h3 className="font-bold text-base text-maroon mb-1">
                    Plateforme · {moisPlats ? MOIS[moisPlats - 1].toLowerCase() : depuis}
                  </h3>
                  <Tableau
                    entetes={[o === "familles" ? "Famille" : "Plat", "Qté", "Ventes nettes"]}
                    lignes={
                      o === "familles"
                        ? famillesPf.map((f) => [f.famille, nb(f.quantite), fcfa(f.ventes)])
                        : platsPf.map((p) => [sansEmoji(p.plat), nb(p.quantite), fcfa(p.ventes_nettes)])
                    }
                  />
                </div>
              </div>
            ))}
          </Section>

          <Section titre="Clients" note={`Plateforme uniquement, ${depuis} (Loyverse n'a pas de clients).`}>
            {bilan.clients ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
                  {[
                    ["Clients actifs", nb(bilan.clients.actifs)],
                    ["Nouveaux", nb(bilan.clients.nouveaux)],
                    ["2 commandes ou plus", nb(bilan.clients.fideles)],
                    ["Panier moyen", fcfa(bilan.clients.panier_moyen)],
                    ["Commandes par client", nb(Number(bilan.clients.frequence))],
                  ].map(([titre, valeur]) => (
                    <div key={titre} className="rounded-xl bg-[#faf4e8] p-3">
                      <div className="text-[13px] text-[#8a7f6e]">{titre}</div>
                      <div className="font-mega text-xl text-maroon mt-0.5">{valeur}</div>
                    </div>
                  ))}
                </div>
                <h3 className="font-bold text-base text-ink mb-1">Top 10 par montant dépensé</h3>
                <Tableau
                  entetes={["Client", "Commandes", "Montant"]}
                  lignes={(bilan.clients.top ?? []).map((c) => [sansEmoji(c.nom), nb(c.commandes), fcfa(c.montant)])}
                />
              </>
            ) : (
              <p className="text-base text-[#8a7f6e]">Non disponible pour cette année.</p>
            )}
          </Section>

          <Section titre="Zones, paiements, heures" note={`Plateforme uniquement, ${depuis}.`}>
            <div className="grid md:grid-cols-3 print:grid-cols-3 gap-5">
              <div>
                <h3 className="font-bold text-base text-ink mb-1">Zones de livraison</h3>
                {zonesConnues ? (
                  <Tableau entetes={["Zone", "Cmd", "Ventes"]} lignes={bilan.zones.map((z) => [z.zone ?? "Non renseignée", nb(z.commandes), fcfa(z.ventes_nettes)])} />
                ) : (
                  <p className="text-base text-[#8a7f6e]">Non disponible : aucune commande n&apos;a de zone renseignée.</p>
                )}
              </div>
              <div>
                <h3 className="font-bold text-base text-ink mb-1">Modes de paiement</h3>
                <Tableau
                  entetes={["Mode", "Cmd", "Ventes"]}
                  lignes={bilan.paiements.map((p) => [PAIEMENTS[p.mode] ?? p.mode, nb(p.commandes), fcfa(p.ventes_nettes)])}
                  vide="Non disponible : les commandes ont été saisies après coup, avec un mode par défaut."
                />
              </div>
              <div>
                <h3 className="font-bold text-base text-ink mb-1">Heures de commande</h3>
                <Tableau
                  entetes={["Heure", "Cmd", "Ventes"]}
                  lignes={bilan.heures.map((h) => [`${h.heure} h`, nb(h.commandes), fcfa(h.ventes_nettes)])}
                  vide="Non disponible : les commandes ont été saisies après coup, sans heure réelle."
                />
                {bilan.commandes_avec_heure > 0 && (
                  <p className="text-sm text-[#8a7f6e] mt-2">
                    Sur {nb(bilan.commandes_avec_heure)} commandes prises en direct (sur {nb(t.commandes)}).
                  </p>
                )}
              </div>
            </div>
          </Section>

          <Section titre="Dépenses et bénéfice net" note={`Module Finance, ${depuis}. Les achats à crédit sont inclus, les prêts exclus.`}>
            <Tableau
              entetes={["Mois", "Ventes plateforme", "Dépenses", "Bénéfice net"]}
              vide="Non disponible pour cette année."
              lignes={bilan.mois
                .filter((m) => m.plateforme !== null || m.depenses !== null)
                .map((m) => [
                  MOIS[m.mois - 1],
                  fcfa(m.plateforme),
                  fcfa(m.depenses),
                  fcfa(m.plateforme !== null && m.depenses !== null ? m.plateforme - m.depenses : null),
                ])}
            />
            {!!t.depenses_credit && (
              <p className="text-base text-ink mt-3">
                Total des dépenses : {fcfa(t.depenses)}, dont payées à crédit : {fcfa(t.depenses_credit)}.
              </p>
            )}
            {bilan.depenses_categories.length > 0 && (
              <div className="mt-4">
                <h3 className="font-bold text-base text-ink mb-1">Par catégorie</h3>
                <Tableau entetes={["Catégorie", "Montant"]} lignes={bilan.depenses_categories.map((d) => [CATEGORIES[d.categorie] ?? d.categorie, fcfa(d.montant)])} />
              </div>
            )}
            <p className="text-sm text-[#8a7f6e] mt-3">
              Bénéfice net = ventes moins dépenses saisies. Le coût des marchandises n&apos;est pas retiré une seconde fois : les achats sont déjà dans les dépenses.
            </p>
          </Section>
        </>
      )}
    </div>
  );
}
