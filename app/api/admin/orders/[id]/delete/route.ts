import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerAuthClient, createServiceClient } from "@/lib/supabase/server";
import { estMembreEquipe } from "@/lib/supabase/staff";

/**
 * Suppression RÉELLE et irréversible d'une commande. orders n'a aucune
 * policy RLS de DELETE pour "authenticated" (uniquement select/update) —
 * passage obligé par le service role, comme les autres écritures
 * bloquées par RLS dans ce projet. order_items/order_supplements/
 * order_assignments partent en cascade (FK on delete cascade) ; la vente
 * Finance liée est supprimée par la base, qui la journalise dans
 * finance_sync_log (migration 0055).
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const authClient = createServerAuthClient();
  const {
    data: { user },
  } = await authClient.auth.getUser();

  if (!user || !(await estMembreEquipe(authClient))) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const supabase = createServiceClient();
  const orderId = params.id;

  const { data: order, error: findError } = await supabase.from("orders").select("id, order_number").eq("id", orderId).maybeSingle();
  if (findError || !order) {
    return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  }

  const { error: deleteError } = await supabase.from("orders").delete().eq("id", orderId);
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true, orderNumber: order.order_number });
}
