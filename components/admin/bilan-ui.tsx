import { formatFcfa } from "@/lib/format";
import type { BilanData } from "@/lib/bilan";

export const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
export const ND = "non disponible";
export const CARTE = "bg-white border border-[#ece2cd] rounded-2xl p-4 md:p-5 print:break-inside-avoid";

export const fcfa = (v: number | null | undefined) => (v === null || v === undefined ? ND : formatFcfa(Math.round(v)));
export const plus = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

export function dateLongue(d: string, avecAnnee = false): string {
  const [a, m, j] = d.split("-").map(Number);
  return `${j === 1 ? "1er" : j} ${MOIS[m - 1].toLowerCase()}${avecAnnee ? ` ${a}` : ""}`;
}

/** Bandeau de couverture : toutes les dates viennent des données. */
export function texteCouverture(s: BilanData["suivi"]): string {
  const moisPf = s.plateforme_debut ? MOIS[Number(s.plateforme_debut.slice(5, 7)) - 1].toLowerCase() : null;
  const sources = [
    s.defter_debut && s.defter_fin ? `du ${dateLongue(s.defter_debut)} au ${dateLongue(s.defter_fin)} (Defter)` : null,
    moisPf ? `depuis ${moisPf} (plateforme)` : null,
  ].filter(Boolean);
  if (!sources.length) return "Aucune dépense enregistrée pour cette année.";
  const trous = s.non_enregistre.map((p) => `${dateLongue(p.debut)} au ${dateLongue(p.fin)}`);
  return [
    `Dépenses suivies : ${sources.join(", puis ")}.`,
    trous.length ? `Non enregistrées : ${trous.join(", ")}. Le résultat est donc partiel.` : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Suivi des dépenses d'un mois, d'après les périodes non enregistrées. */
export function suiviMois(annee: number, mois: number, s: BilanData["suivi"]): "complet" | "partiel" | "non enregistré" {
  const mm = String(mois).padStart(2, "0");
  const debut = `${annee}-${mm}-01`;
  const fin = `${annee}-${mm}-${String(new Date(Date.UTC(annee, mois, 0)).getUTCDate()).padStart(2, "0")}`;
  if (s.non_enregistre.some((p) => p.debut <= debut && p.fin >= fin)) return "non enregistré";
  return s.non_enregistre.some((p) => p.debut <= fin && p.fin >= debut) ? "partiel" : "complet";
}

export function Section({ titre, note, children }: { titre: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={`${CARTE} mt-4`}>
      <h2 className="font-bold text-lg text-ink">{titre}</h2>
      {note && <p className="text-sm text-[#8a7f6e] mt-0.5">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Tableau({ entetes, lignes, vide }: { entetes: string[]; lignes: React.ReactNode[][]; vide?: string }) {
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
