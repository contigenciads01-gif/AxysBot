import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { ULTRABRAIN_PROFILES, type UltraBrainMode } from "@/engine/ultrabrain/modes";

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const { data: settingsData } = await db()
      .from("settings")
      .select("ultrabrain_mode")
      .limit(1)
      .maybeSingle();

    const activeMode: UltraBrainMode = (settingsData?.ultrabrain_mode as UltraBrainMode) || "aggressive";

    return NextResponse.json({
      ok: true,
      activeMode,
      activeProfile: ULTRABRAIN_PROFILES[activeMode],
      profiles: ULTRABRAIN_PROFILES,
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      mode?: UltraBrainMode;
      accountId?: string;
    };

    if (!body.mode || !["safe", "medium", "aggressive", "ultra_aggressive"].includes(body.mode)) {
      return NextResponse.json({ error: "Modo UltraBrain inválido." }, { status: 400 });
    }

    const selectedMode = body.mode;

    // Se passou accountId, atualiza a conta específica
    if (body.accountId) {
      await db()
        .from("platform_accounts")
        .update({
          ultrabrain_mode: selectedMode,
          updated_at: new Date().toISOString(),
        })
        .eq("id", body.accountId);
    }

    // Atualiza globalmente em settings
    const { data: existing } = await db().from("settings").select("id").limit(1).maybeSingle();
    if (existing?.id) {
      await db()
        .from("settings")
        .update({
          ultrabrain_mode: selectedMode,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await db().from("settings").insert({
        ultrabrain_mode: selectedMode,
        updated_at: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      ok: true,
      mode: selectedMode,
      profile: ULTRABRAIN_PROFILES[selectedMode],
      message: `Modo UltraBrain alterado com sucesso para ${ULTRABRAIN_PROFILES[selectedMode].name}!`,
    });
  } catch (e) {
    return fail(e);
  }
}
