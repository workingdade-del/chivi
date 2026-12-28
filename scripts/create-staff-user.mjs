// Usage: node scripts/create-staff-user.mjs <email> <password>
// Crée (ou met à jour le mot de passe d'un) compte Supabase Auth utilisé
// pour se connecter aux PWA Cuisine et Admin, et l'ajoute à l'équipe
// (table equipe_membres : sans elle, un compte n'a accès à rien).
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";

const envFile = readFileSync(new URL("../.env.local", import.meta.url), "utf-8");
for (const line of envFile.split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) process.env[match[1]] = match[2];
}

const [, , email, password] = process.argv;
if (!email || !password) {
  console.error("Usage: node scripts/create-staff-user.mjs <email> <password>");
  process.exit(1);
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

const { data: existing } = await supabase.auth.admin.listUsers();
const found = existing?.users.find((u) => u.email === email);

let userId = found?.id;
if (found) {
  const { error } = await supabase.auth.admin.updateUserById(found.id, { password });
  if (error) throw error;
  console.log(`Mot de passe mis à jour pour ${email}`);
} else {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  userId = data.user.id;
  console.log(`Compte créé pour ${email}`);
}

const { error: equipeError } = await supabase.from("equipe_membres").upsert({ user_id: userId, nom: email });
if (equipeError) throw equipeError;
console.log(`${email} fait partie de l'équipe.`);
