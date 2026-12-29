// ============================================================
// Import des dépenses du cahier Defter pour le Bilan annuel.
//
//   node scripts/import-defter.mjs            contrôles seuls, n'écrit RIEN
//   node scripts/import-defter.mjs --apply    écrit dans la base visée par .env.local
//
// Prérequis pour --apply : migration 0056 appliquée.
// Relançable : les lignes sont mises à jour, pas dupliquées, et la case
// « remboursé » déjà cochée dans l'application est conservée.
// Les VENTES du cahier ne sont pas importées (Loyverse reste la source).
// ============================================================

import { readFileSync } from "fs";
import { createClient } from "@supabase/supabase-js";

const ATTENDU = {
  lignes: 118,
  total: 541725,
  oui: 471700,
  "séparé": 65825,
  non: 4200,
  romuald: 40400,
};
const ROMUALD = "Romuald (à rembourser)";

const APPLY = process.argv.includes("--apply");
const lire = (chemin) => readFileSync(new URL(chemin, import.meta.url), "utf-8");

// IMPORT_ENV_FILE (chemin absolu) permet de viser un autre projet, par exemple le test.
const FICHIER_ENV = process.env.IMPORT_ENV_FILE || "../.env.local";
for (const line of lire(FICHIER_ENV).split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
}

/** CSV avec guillemets (certaines descriptions contiennent des virgules). */
function lireCsv(chemin) {
  const texte = lire(chemin).replace(/^﻿/, "");
  const lignes = [];
  let ligne = [];
  let champ = "";
  let guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"' && texte[i + 1] === '"') {
        champ += '"';
        i++;
      } else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === ",") {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n") {
      ligne.push(champ.replace(/\r$/, ""));
      lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  if (champ || ligne.length) {
    ligne.push(champ.replace(/\r$/, ""));
    lignes.push(ligne);
  }
  const [entetes, ...reste] = lignes;
  return reste.filter((l) => l.some((v) => v !== "")).map((l) => Object.fromEntries(entetes.map((e, i) => [e, l[i]])));
}

const erreurs = [];
const lignes = lireCsv("../data/defter/depenses-defter.csv").map((l, i) => {
  const montant = Number(l.montant_fcfa);
  const ou = `ligne ${i + 2} du fichier (${l.ligne_defter})`;
  if (!Number.isInteger(montant)) erreurs.push(`${ou} : montant illisible « ${l.montant_fcfa} »`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date)) erreurs.push(`${ou} : date illisible « ${l.date} »`);
  if (!["oui", "séparé", "non"].includes(l.dans_le_bilan)) erreurs.push(`${ou} : dans_le_bilan inconnu « ${l.dans_le_bilan} »`);
  if (!["caisse", ROMUALD].includes(l.paye_par)) erreurs.push(`${ou} : paye_par inconnu « ${l.paye_par} »`);
  return {
    source: "defter",
    rang: i + 1,
    ligne_defter: l.ligne_defter,
    date: l.date,
    date_estimee: l.date_estimee === "oui",
    description: l.description,
    montant,
    categorie: l.categorie,
    dans_le_bilan: l.dans_le_bilan,
    remarque: l.remarque || null,
    paye_par: l.paye_par,
  };
});

console.log(`Base visée par ${FICHIER_ENV} : ${process.env.NEXT_PUBLIC_SUPABASE_URL}`);
console.log(APPLY ? "Mode : ÉCRITURE (--apply)\n" : "Mode : contrôles seuls, rien ne sera écrit\n");

const somme = (filtre) => lignes.filter(filtre).reduce((s, l) => s + l.montant, 0);
const obtenu = {
  lignes: lignes.length,
  total: somme(() => true),
  oui: somme((l) => l.dans_le_bilan === "oui"),
  "séparé": somme((l) => l.dans_le_bilan === "séparé"),
  non: somme((l) => l.dans_le_bilan === "non"),
  romuald: somme((l) => l.paye_par === ROMUALD),
};
for (const [nom, attendu] of Object.entries(ATTENDU)) {
  const ok = obtenu[nom] === attendu;
  console.log(`  ${ok ? "OK " : "ÉCART"}  ${nom} : ${obtenu[nom]} (attendu ${attendu})`);
  if (!ok) erreurs.push(`${nom} : ${obtenu[nom]} au lieu de ${attendu}`);
}

if (erreurs.length) {
  console.error("\nImport ARRÊTÉ, rien n'a été écrit :\n  " + erreurs.join("\n  "));
  process.exit(1);
}

if (!APPLY) {
  console.log("\nRien n'a été écrit. Ajoutez --apply pour importer.");
  process.exit(0);
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const { error } = await supabase.from("historique_depenses").upsert(lignes, { onConflict: "source,rang" });
if (error) {
  console.error("Échec de l'écriture :", error.message);
  process.exit(1);
}
const { data, error: erreurLecture } = await supabase.from("historique_depenses").select("montant").eq("source", "defter");
if (erreurLecture) {
  console.error("Relecture impossible :", erreurLecture.message);
  process.exit(1);
}
const enBase = data.reduce((s, l) => s + l.montant, 0);
console.log(`\nImporté. En base : ${data.length} lignes, total ${enBase}.`);
if (data.length !== ATTENDU.lignes || enBase !== ATTENDU.total) {
  console.error("ÉCART entre la base et le fichier : à vérifier.");
  process.exit(1);
}
