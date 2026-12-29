"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { BilanData } from "@/lib/bilan";
import { CARTE, MOIS, Section, Tableau, dateLongue, fcfa, plus, suiviMois } from "@/components/admin/bilan-ui";

/** Chiffres du résultat, avec ou sans les écarts de caisse. */
export function calculerResultat(bilan: BilanData, inclureEcarts: boolean) {
  const t = bilan.totaux;
  const ecart = inclureEcarts ? (bilan.ecarts_caisse?.net ?? 0) : 0;
  const depenses = t.depenses === null && !ecart ? null : (t.depenses ?? 0) + ecart;
  const resultat = t.resultat === null ? null : t.resultat - ecart;
  const ventes = t.ventes_nettes.total;
  const aExpliquer = ventes === null || depenses === null ? null : ventes - depenses - bilan.solde_caisse_reel;
  const phrase =
    aExpliquer === null
      ? "Non disponible : il manque les ventes ou les dépenses."
      : `${fcfa(ventes)} de ventes − ${fcfa(depenses)} de dépenses enregistrées − ${fcfa(bilan.solde_caisse_reel)} en caisse au 31 décembre = ${fcfa(aExpliquer)} de dépenses non enregistrées à expliquer.`;
  return { depenses, resultat, aExpliquer, phrase };
}

/** Écritures faites depuis le bilan (réservées à l'équipe par la base). */
function useEcriture() {
  const router = useRouter();
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function ecrire(action: (db: SupabaseClient) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
    setEnCours(true);
    setErreur(null);
    // Tables non décrites dans les types générés.
    const { data, error } = await action(createClient() as unknown as SupabaseClient);
    setEnCours(false);
    if (error || !data?.length) {
      setErreur(error?.message ?? "Rien n'a été enregistré.");
      return;
    }
    router.refresh();
  }

  return { ecrire, enCours, erreur };
}

function Montant({ annee, colonne, libelle, valeur }: { annee: number; colonne: "solde_caisse_reel" | "du_livreur"; libelle: string; valeur: number }) {
  const [saisie, setSaisie] = useState(String(valeur));
  const { ecrire, enCours, erreur } = useEcriture();
  const nombre = Number(saisie);
  const valide = saisie.trim() !== "" && Number.isInteger(nombre) && nombre >= 0;

  return (
    <form
      className="print:hidden mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valide) ecrire((db) => db.from("bilan_reglages_annee").upsert({ annee, [colonne]: nombre }, { onConflict: "annee" }).select("annee"));
      }}
    >
      <label className="block text-sm font-semibold text-[#8a7f6e]">
        {libelle}
        <span className="flex gap-2 mt-1">
          <input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            className="w-40 border-2 border-[#e6dcc4] rounded-xl px-3 py-2 text-base text-ink bg-white"
          />
          <button
            type="submit"
            disabled={enCours || !valide || nombre === valeur}
            className="px-4 py-2 rounded-full text-sm font-bold bg-amber text-maroon-deep transition active:scale-95 disabled:opacity-50"
          >
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        </span>
      </label>
      {erreur && <p className="text-sm text-chilli mt-1">{erreur}</p>}
    </form>
  );
}

function OptionEcarts({ bilan, inclure, changer }: { bilan: BilanData; inclure: boolean; changer: (v: boolean) => void }) {
  if (!bilan.ecarts_caisse) return null;
  return (
    <label className="flex items-center gap-2 text-base text-ink print:hidden">
      <input type="checkbox" checked={inclure} onChange={(e) => changer(e.target.checked)} className="w-5 h-5 accent-[#7C0000]" />
      Inclure les écarts de caisse ({fcfa(bilan.ecarts_caisse.net)}) dans le résultat
    </label>
  );
}

/** En tête du bilan : résultat partiel, montant à expliquer, dettes. */
export function EnTeteResultat({ bilan, inclureEcarts, changerEcarts }: { bilan: BilanData; inclureEcarts: boolean; changerEcarts: (v: boolean) => void }) {
  const r = calculerResultat(bilan, inclureEcarts);
  return (
    <div className="mt-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className={CARTE}>
          <div className="text-sm font-semibold text-[#8a7f6e]">Résultat enregistré (partiel)</div>
          <div className="font-mega text-3xl text-maroon mt-1">{fcfa(r.resultat)}</div>
          <div className="text-[13px] text-[#8a7f6e] mt-1">
            Ventes nettes moins dépenses enregistrées, écarts de caisse {inclureEcarts ? "inclus" : "non inclus"}.
          </div>
        </div>
        <div className={CARTE}>
          <div className="text-sm font-semibold text-[#8a7f6e]">Dépenses non enregistrées à expliquer</div>
          <div className="font-mega text-3xl text-maroon mt-1">{fcfa(r.aExpliquer)}</div>
          <div className="text-[13px] text-ink mt-1">{r.phrase}</div>
          <Montant
            key={bilan.solde_caisse_reel}
            annee={bilan.annee}
            colonne="solde_caisse_reel"
            libelle="Solde de caisse réel au 31 décembre"
            valeur={bilan.solde_caisse_reel}
          />
        </div>
        <div className={CARTE}>
          <div className="text-sm font-semibold text-[#8a7f6e]">Dettes connues</div>
          <div className="font-mega text-3xl text-maroon mt-1">{fcfa(bilan.dettes.total)}</div>
          <div className="text-[13px] text-[#8a7f6e] mt-1">Détail dans le bloc « Dettes » plus bas.</div>
        </div>
      </div>
      <div className="mt-3">
        <OptionEcarts bilan={bilan} inclure={inclureEcarts} changer={changerEcarts} />
      </div>
    </div>
  );
}

export function SectionsDepenses({ bilan, inclureEcarts }: { bilan: BilanData; inclureEcarts: boolean }) {
  const t = bilan.totaux;
  const r = calculerResultat(bilan, inclureEcarts);
  const ecarts = bilan.ecarts_caisse;
  const d = bilan.dettes;
  const { ecrire, enCours, erreur } = useEcriture();

  const moisSuivis = bilan.mois.filter((m) => m.loyverse !== null || m.plateforme !== null || m.depenses !== null);
  const moisSalaires = moisSalaireAffiches(bilan);

  function cocher(ligne: string, rembourse: boolean) {
    ecrire((db) =>
      db
        .from("historique_depenses")
        .update({ rembourse, rembourse_le: rembourse ? new Date().toISOString() : null })
        .eq("source", "defter")
        .eq("ligne_defter", ligne)
        .neq("paye_par", "caisse")
        .gte("date", `${bilan.annee}-01-01`)
        .lte("date", `${bilan.annee}-12-31`)
        .select("id")
    );
  }

  return (
    <>
      <Section titre="Dépenses et résultat" note="Plateforme (module Finance) et cahier Defter. Les achats à crédit sont inclus, les prêts exclus.">
        <Tableau
          entetes={["Mois", "Ventes nettes", "Dépenses", "Résultat", "Suivi des dépenses"]}
          vide="Non disponible pour cette année."
          lignes={moisSuivis.map((m) => {
            const ventes = plus(m.loyverse, m.plateforme);
            return [
              MOIS[m.mois - 1],
              fcfa(ventes),
              fcfa(m.depenses),
              fcfa(ventes !== null && m.depenses !== null ? ventes - m.depenses : null),
              m.depenses === null ? "aucune dépense saisie" : suiviMois(bilan.annee, m.mois, bilan.suivi),
            ];
          })}
        />
        <p className="text-base text-ink mt-3">
          Dépenses enregistrées : {fcfa(t.depenses)} (plateforme {fcfa(t.depenses_plateforme)}, Defter {fcfa(t.depenses_defter)})
          {t.depenses_credit ? `, dont achats à crédit sur la plateforme : ${fcfa(t.depenses_credit)}` : ""}.
        </p>
        <p className="text-sm text-[#8a7f6e] mt-1">
          Le résultat total compte toutes les ventes, y compris celles des périodes sans dépenses notées : la somme des lignes mensuelles disponibles peut différer.
        </p>

        <div className="mt-4">
          <h3 className="font-bold text-base text-ink mb-1">Par catégorie</h3>
          <Tableau
            entetes={["Catégorie", "Plateforme", "Defter", "Total"]}
            lignes={[
              ...bilan.depenses_categories.map((c) => [c.categorie, fcfa(c.plateforme), fcfa(c.defter), fcfa(c.montant)]),
              ...(inclureEcarts && ecarts ? [["Écarts de caisse non détaillés", fcfa(0), fcfa(ecarts.net), fcfa(ecarts.net)]] : []),
              ...(bilan.depenses_categories.length
                ? [["Total", fcfa(t.depenses_plateforme ?? 0), fcfa((t.depenses_defter ?? 0) + (inclureEcarts ? (ecarts?.net ?? 0) : 0)), fcfa(r.depenses)]]
                : []),
            ]}
          />
        </div>

        {bilan.doublons_ecartes.length > 0 && (
          <div className="mt-4">
            <h3 className="font-bold text-base text-ink mb-1">Saisies Finance écartées car déjà dans le cahier</h3>
            <Tableau entetes={["Libellé", "Date", "Montant"]} lignes={bilan.doublons_ecartes.map((x) => [x.description ?? "—", dateLongue(x.date), fcfa(x.montant)])} />
          </div>
        )}
      </Section>

      <Section titre="Salaires" note="Salaires enregistrés, classés par mois de paiement (cahier Defter et plateforme).">
        <Tableau
          entetes={["Mois", "Defter", "Plateforme", "Total"]}
          lignes={moisSalaires.map((s) => {
            const total = plus(s.defter, s.plateforme);
            return [MOIS[s.mois - 1], fcfa(s.defter ?? 0), fcfa(s.plateforme ?? 0), total === null ? "aucun salaire enregistré" : fcfa(total)];
          })}
        />
      </Section>

      {ecarts && (
        <Section
          titre="Écarts de caisse non détaillés"
          note={`Hors résultat principal${inclureEcarts ? " (inclus en ce moment à votre demande)" : ""}.`}
        >
          <Tableau
            entetes={["Ligne", "Date", "Montant"]}
            lignes={[
              ...ecarts.lignes.map((l) => [l.description, dateLongue(l.date), fcfa(l.montant)]),
              ["Sorties non détaillées", "", fcfa(ecarts.sorties)],
              ["Moins les rajouts de caisse non retenus", "", fcfa(-ecarts.rajouts)],
              ["Écart net", "", fcfa(ecarts.net)],
            ]}
          />
        </Section>
      )}

      <Section titre="Dettes">
        <p className="font-mega text-2xl text-maroon">Total des dettes : {fcfa(d.total)}</p>

        <h3 className="font-bold text-base text-ink mt-4 mb-1">Avances de Romuald à rembourser : {fcfa(d.avances_dues)}</h3>
        <Tableau
          entetes={["Achats", "Date", "Montant", "Remboursé"]}
          vide="Aucune avance enregistrée pour cette année."
          lignes={d.avances.map((a) => [
            a.libelle,
            dateLongue(a.date),
            fcfa(a.montant),
            <span key={a.ligne_defter}>
              <input
                type="checkbox"
                aria-label={`Remboursé : avance du ${dateLongue(a.date)}`}
                checked={a.rembourse}
                disabled={enCours}
                onChange={(e) => cocher(a.ligne_defter, e.target.checked)}
                className="w-5 h-5 accent-[#7C0000] print:hidden"
              />
              <span className="hidden print:inline">{a.rembourse ? "oui" : "non"}</span>
            </span>,
          ])}
        />
        {erreur && <p className="text-sm text-chilli mt-1">{erreur}</p>}

        <p className="text-base text-ink mt-4">
          <span className="font-bold">Achats à crédit de la plateforme :</span> {fcfa(d.credit)}
        </p>
        <p className="text-base text-ink mt-2">
          <span className="font-bold">Dû au livreur (hors bilan) :</span> {fcfa(d.livreur)}
        </p>
        <Montant key={d.livreur} annee={bilan.annee} colonne="du_livreur" libelle="Modifier le montant dû au livreur" valeur={d.livreur} />
      </Section>
    </>
  );
}

/** Du premier mois suivi jusqu'au mois en cours (ou décembre pour une année passée). */
export function moisSalaireAffiches(bilan: BilanData) {
  const debut = bilan.suivi.defter_debut ?? bilan.suivi.plateforme_debut;
  if (!debut) return [];
  const aujourdhui = new Date(Date.now() + 60 * 60 * 1000); // Cotonou = UTC+1
  const dernier = aujourdhui.getUTCFullYear() > bilan.annee ? 12 : aujourdhui.getUTCMonth() + 1;
  return bilan.salaires.filter((s) => s.mois >= Number(debut.slice(5, 7)) && s.mois <= dernier);
}
