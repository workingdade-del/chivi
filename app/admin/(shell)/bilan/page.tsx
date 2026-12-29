import { getBilan } from "@/lib/bilan";
import { BilanScreen } from "@/components/admin/BilanScreen";

export const dynamic = "force-dynamic";

const PREMIERE_ANNEE = 2026;

export default async function AdminBilanPage({ searchParams }: { searchParams: { annee?: string } }) {
  const anneeCourante = new Date(Date.now() + 60 * 60 * 1000).getUTCFullYear(); // Cotonou = UTC+1
  const demandee = Number(searchParams.annee);
  const annee = Number.isInteger(demandee) && demandee >= 2000 && demandee <= 2100 ? demandee : PREMIERE_ANNEE;
  const annees: number[] = [];
  for (let a = Math.max(anneeCourante, PREMIERE_ANNEE); a >= PREMIERE_ANNEE; a--) annees.push(a);
  if (!annees.includes(annee)) annees.push(annee);

  const { data, error } = await getBilan(annee);

  // Sans « suivi », la base répond encore avec l'ancienne version de la fonction.
  if (!data?.suivi) {
    return (
      <div className="bg-white border border-[#ece2cd] rounded-2xl p-6 text-base text-ink max-w-2xl">
        <div className="font-bold text-lg text-maroon mb-2">Bilan indisponible</div>
        <p>Vérifiez que la migration 0056_depenses_defter.sql a bien été appliquée dans Supabase, puis rechargez la page.</p>
        {error && <p className="mt-3 text-sm text-[#9a8b78] break-words">Détail technique : {error}</p>}
      </div>
    );
  }

  return <BilanScreen key={annee} bilan={data} annees={annees} />;
}
