import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerAuthClient, createServiceClient } from "@/lib/supabase/server";
import { normalizePhone, sendWhatsappText, extractMessageId } from "@/lib/whatsapp";
import { estMembreEquipe } from "@/lib/supabase/staff";

/** Réponse manuelle envoyée par un membre du staff depuis la console Admin. */
export async function POST(req: NextRequest) {
  const authClient = createServerAuthClient();
  const {
    data: { user },
  } = await authClient.auth.getUser();

  if (!user || !(await estMembreEquipe(authClient))) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { profileId, driverId, phone, message } = (await req.json()) as {
    profileId?: string | null;
    driverId?: string | null;
    phone: string;
    message: string;
  };

  if (!phone || !message?.trim()) {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  }

  const normalizedPhone = normalizePhone(phone);

  let waMessageId: string | null = null;
  try {
    const sendResult = await sendWhatsappText(normalizedPhone, message);
    waMessageId = extractMessageId(sendResult);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Échec de l'envoi WhatsApp" },
      { status: 502 }
    );
  }

  const supabase = createServiceClient();
  await supabase.from("whatsapp_messages").insert({
    profile_id: profileId ?? null,
    driver_id: driverId ?? null,
    wa_message_id: waMessageId,
    direction: "outbound",
    phone: normalizedPhone,
    message_type: "text",
    content: message,
  });

  return NextResponse.json({ sent: true });
}
