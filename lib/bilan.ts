import { createClient } from "@/lib/supabase/server";

/** null = « non disponible » (jamais confondu avec zéro). */
type N = number | null;

export interface ParSource {
  loyverse: N;
  plateforme: N;
  total: N;
}

export type EtatMois = "complet" | "partiel" | "en_cours" | "non_enregistre" | "aucune_donnee" | "avant_ouverture" | "a_venir";

export interface BilanData {
  annee: number;
  reglages: {
    date_debut_plateforme: string;
    date_cout_fiable: string;
    loyverse_debut: string | null;
    loyverse_fin: string | null;
  };
  a_loyverse: boolean;
  a_plateforme: boolean;
  totaux: {
    ventes_brutes: ParSource;
    remises: ParSource;
    remboursements: ParSource;
    ventes_nettes: ParSource;
    cout_marchandises: ParSource;
    marge_brute: ParSource;
    base_marge: ParSource;
    couverture_cout_plateforme_pct: N;
    depenses: N;
    depenses_plateforme: N;
    depenses_defter: N;
    /** Part des dépenses payées à crédit (compte « Dettes »). */
    depenses_credit: N;
    /** Ventes nettes totales moins dépenses enregistrées. */
    resultat: N;
    commandes: N;
    jours_activite: N;
    moyenne_jour: N;
    meilleur_jour: { date: string; ventes_nettes: number; source: "loyverse" | "plateforme" } | null;
    meilleur_mois: { mois: number; ventes_nettes: number } | null;
  };
  mois: { mois: number; etat: EtatMois; loyverse: N; plateforme: N; commandes: N; depenses: N }[];
  jours_non_enregistres: string[];
  jours_semaine: { jour: number; loyverse: N; plateforme: N; jours_activite: number }[];
  articles_loyverse: { article: string; famille: string; quantite: number; ventes_nettes: number }[];
  plats_plateforme: { mois: number; plat: string; famille: string; quantite: number; ventes_nettes: number }[];
  clients: {
    actifs: number;
    nouveaux: number;
    fideles: number;
    panier_moyen: number;
    frequence: number;
    top: { nom: string; commandes: number; montant: number }[] | null;
  } | null;
  zones: { zone: string | null; commandes: number; ventes_nettes: number }[];
  paiements: { mode: string; commandes: number; ventes_nettes: number }[];
  heures: { heure: number; commandes: number; ventes_nettes: number }[];
  commandes_avec_heure: number;
  depenses_categories: { categorie: string; montant: number; defter: number; plateforme: number }[];
  suivi: {
    defter_debut: string | null;
    defter_fin: string | null;
    plateforme_debut: string | null;
    plateforme_fin: string | null;
    non_enregistre: { debut: string; fin: string }[];
  };
  /** Lignes du cahier classées « séparé » : hors résultat principal. */
  ecarts_caisse: {
    sorties: number;
    rajouts: number;
    net: number;
    lignes: { date: string; description: string; montant: number }[];
  } | null;
  dettes: {
    avances: { ligne_defter: string; date: string; montant: number; rembourse: boolean; libelle: string }[];
    avances_dues: number;
    credit: number;
    livreur: number;
    total: number;
  };
  salaires: { mois: number; defter: N; plateforme: N }[];
  solde_caisse_reel: number;
  doublons_ecartes: { date: string; montant: number; description: string | null }[];
}

/** Tout le bilan est calculé côté base (fonction bilan_annuel, migrations 0050 puis 0056). */
export async function getBilan(annee: number): Promise<{ data: BilanData | null; error: string | null }> {
  const supabase = createClient();
  // La fonction n'est pas décrite dans les types générés : on précise sa signature ici.
  const client = supabase as unknown as {
    rpc(fn: "bilan_annuel", args: { annee: number }): PromiseLike<{ data: BilanData | null; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc("bilan_annuel", { annee });
  if (error) {
    console.error("[bilan] échec bilan_annuel :", error.message);
    return { data: null, error: error.message };
  }
  return { data, error: null };
}
