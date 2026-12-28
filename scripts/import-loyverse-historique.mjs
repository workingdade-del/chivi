// ============================================================
// Import de l'historique Loyverse (2026-02-15 → 2026-07-31) pour le Bilan annuel.
//
//   node scripts/import-loyverse-historique.mjs            contrôles seuls, n'écrit RIEN
//   node scripts/import-loyverse-historique.mjs --apply    écrit dans la base visée par .env.local
//
// Prérequis pour --apply : migration 0050 appliquée.
// Relançable : les lignes sont mises à jour, pas dupliquées. La famille d'un
// article déjà en base est conservée (vos corrections ne sont pas écrasées).
// ============================================================

import { readFileSync } from "fs";
import { createClient } from "@supabase/supabase-js";

const DEBUT = "2026-02-15";
const FIN = "2026-07-31";

const ATTENDU_JOUR = {
  "Ventes brutes": 1073300,
  Remboursements: 2500,
  "Réductions": 8100,
  "Ventes nettes": 1062700,
  "Coût des marchandises": 577417,
};
// Du 15/02 au 31/07 inclus, jours fermés compris. (Le brief indiquait 119, ce qui
// correspond au nombre de jours à partir du 04/04, pas du 15/02.)
const ATTENDU_LIGNES_JOUR = 167;
const ATTENDU_ARTICLES = 56;
const ATTENDU_UNITES = 851;

const APPLY = process.argv.includes("--apply");
const lire = (chemin) => readFileSync(new URL(chemin, import.meta.url), "utf-8");

// IMPORT_ENV_FILE (chemin absolu) permet de viser un autre projet, par exemple le test.
const FICHIER_ENV = process.env.IMPORT_ENV_FILE || "../.env.local";
for (const line of lire(FICHIER_ENV).split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
}

/** CSV avec guillemets (certains noms d'articles contiennent des virgules). */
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
function nombre(ligne, colonne) {
  const n = Number(ligne[colonne]);
  if (ligne[colonne] === undefined || ligne[colonne] === "" || !Number.isFinite(n)) {
    erreurs.push(`Valeur illisible dans la colonne « ${colonne} » : ${JSON.stringify(ligne)}`);
    return 0;
  }
  return n;
}
function controle(libelle, obtenu, attendu) {
  const ok = obtenu === attendu;
  console.log(`  ${ok ? "OK " : "ERREUR"}  ${libelle} : ${obtenu} (attendu ${attendu})`);
  if (!ok) erreurs.push(`${libelle} : ${obtenu} au lieu de ${attendu}`);
}
const somme = (lignes, colonne) => lignes.reduce((s, l) => s + nombre(l, colonne), 0);
const iso = (d) => d.split("/").reverse().join("-");

// ---------- Ventes par jour ----------
const jours = lireCsv("../data/loyverse/sales-summary-2026-01-01-2026-07-31.csv")
  .map((l) => ({ ...l, date: iso(l.Date) }))
  .filter((l) => l.date >= DEBUT && l.date <= FIN);

console.log(`Base visée par ${FICHIER_ENV} : ${process.env.NEXT_PUBLIC_SUPABASE_URL}`);
console.log(APPLY ? "Mode : ÉCRITURE (--apply)\n" : "Mode : contrôles seuls, rien ne sera écrit\n");
console.log("Ventes par jour");
for (const [colonne, attendu] of Object.entries(ATTENDU_JOUR)) controle(colonne, somme(jours, colonne), attendu);
controle("Lignes (jours)", jours.length, ATTENDU_LIGNES_JOUR);
controle("Dates distinctes", new Set(jours.map((j) => j.date)).size, ATTENDU_LIGNES_JOUR);

// ---------- Ventes par article ----------
const articles = lireCsv("../data/loyverse/item-sales-summary-2026-01-01-2026-07-31.csv");
console.log("\nVentes par article");
controle("Articles", articles.length, ATTENDU_ARTICLES);
controle("Noms d'articles distincts", new Set(articles.map((a) => a.Article)).size, ATTENDU_ARTICLES);
controle("Unités vendues", somme(articles, "Articles vendus"), ATTENDU_UNITES);
controle("Ventes nettes (articles = jours)", somme(articles, "Ventes nettes"), ATTENDU_JOUR["Ventes nettes"]);

if (erreurs.length) {
  console.error("\nIMPORT ARRÊTÉ, rien n'a été écrit :\n- " + erreurs.join("\n- "));
  process.exit(1);
}

// ---------- Familles ----------
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

/** Règles de la base ; à défaut (migration pas encore appliquée), celles écrites dans la migration. */
async function chargerRegles() {
  const { data } = await supabase.from("bilan_familles_regles").select("motif, famille, priorite");
  if (data?.length) return data;
  const sql = lire("../supabase/migrations/0050_bilan_annuel.sql");
  const bloc = sql.slice(sql.indexOf("insert into bilan_familles_regles"), sql.indexOf("on conflict (motif)"));
  return [...bloc.matchAll(/\('((?:[^']|'')*)', '((?:[^']|'')*)', (\d+)\)/g)].map((m) => ({
    motif: m[1].replace(/''/g, "'"),
    famille: m[2].replace(/''/g, "'"),
    priorite: Number(m[3]),
  }));
}

const normaliser = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/’/g, "'").trim();
const enRegex = (motif) =>
  new RegExp("^" + motif.split("%").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");

const regles = (await chargerRegles()).sort(
  (a, b) => a.priorite - b.priorite || b.motif.length - a.motif.length || a.motif.localeCompare(b.motif)
);
const familleDe = (nom) => regles.find((r) => enRegex(r.motif).test(normaliser(nom)))?.famille ?? "Autres";

const { data: existants } = await supabase.from("historique_ventes_article").select("article, famille");
const famillesEnBase = new Map((existants ?? []).map((a) => [a.article, a.famille]));

const lignesArticles = articles.map((a) => ({
  article: a.Article,
  ugs: a.UGS || null,
  categorie: a["Catégorie"] || null,
  famille: famillesEnBase.get(a.Article) ?? familleDe(a.Article),
  quantite: nombre(a, "Articles vendus"),
  ventes_brutes: nombre(a, "Ventes brutes"),
  remboursements: nombre(a, "Remboursements"),
  reductions: nombre(a, "Réductions"),
  ventes_nettes: nombre(a, "Ventes nettes"),
  cout_marchandises: nombre(a, "Coût des marchandises"),
  marge_brute: nombre(a, "Marge brute"),
  source: "loyverse",
  periode_debut: DEBUT,
  periode_fin: FIN,
}));

const lignesJours = jours.map((j) => ({
  date: j.date,
  ventes_brutes: nombre(j, "Ventes brutes"),
  remboursements: nombre(j, "Remboursements"),
  reductions: nombre(j, "Réductions"),
  ventes_nettes: nombre(j, "Ventes nettes"),
  cout_marchandises: nombre(j, "Coût des marchandises"),
  marge_brute: nombre(j, "Marge brute"),
  source: "loyverse",
}));

if (APPLY) {
  const e1 = (await supabase.from("historique_ventes_jour").upsert(lignesJours, { onConflict: "date" })).error;
  if (e1) {
    console.error(`\nÉchec ventes par jour (migration 0050 appliquée ?) : ${e1.message}`);
    process.exit(1);
  }
  const e2 = (await supabase.from("historique_ventes_article").upsert(lignesArticles, { onConflict: "article" })).error;
  if (e2) {
    console.error(`\nÉchec ventes par article : ${e2.message}\nLes jours ont été importés ; relancez après correction.`);
    process.exit(1);
  }
  console.log(`\nImporté : ${lignesJours.length} jours, ${lignesArticles.length} articles.`);
}

// ---------- Rapport ----------
const parFamille = new Map();
for (const a of lignesArticles) parFamille.set(a.famille, (parFamille.get(a.famille) ?? 0) + a.ventes_nettes);
console.log("\nVentes nettes par famille");
for (const [f, v] of [...parFamille].sort((a, b) => b[1] - a[1])) console.log(`  ${f} : ${v}`);

const autres = lignesArticles.filter((a) => a.famille === "Autres");
console.log(`\nArticles en famille « Autres » : ${autres.length ? "" : "aucun"}`);
for (const a of autres) console.log(`  - ${a.article}`);

const sansCout = lignesArticles.filter((a) => a.cout_marchandises === 0);
console.log(`\nArticles sans aucun coût saisi dans Loyverse (marge surestimée) : ${sansCout.length}`);
console.log("  " + sansCout.map((a) => a.article).join(" ; "));

if (!APPLY) console.log("\nRien n'a été écrit. Ajoutez --apply pour importer.");
