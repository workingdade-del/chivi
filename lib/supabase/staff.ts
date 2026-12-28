type RpcClient = {
  rpc: (fn: string) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
};

/**
 * Le compte connecté fait-il partie de l'équipe (table equipe_membres) ?
 * La fonction controle_equipe() est créée par la migration 0053 : tant qu'elle
 * n'est pas appliquée (PGRST202), on garde l'ancien comportement (tout compte
 * connecté) pour ne verrouiller personne. Toute autre erreur refuse l'accès.
 */
export async function estMembreEquipe(supabase: unknown): Promise<boolean> {
  const { data, error } = await (supabase as RpcClient).rpc("controle_equipe");
  if (!error) return data === true;
  if (error.code === "PGRST202") return true;
  console.error("[equipe] contrôle impossible", error.message);
  return false;
}
