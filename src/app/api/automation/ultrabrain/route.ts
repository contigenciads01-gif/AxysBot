import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { ULTRABRAIN_PROFILES, type UltraBrainMode } from "@/engine/ultrabrain/modes";

// Memória persistente de processo para o modo UltraBrain ativo
let activeMemoryMode: UltraBrainMode = "aggressive";

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const { data: settingsData } = await db()
      .from("settings")
      .select("target_filters")
      .limit(1)
      .maybeSingle();

    const storedMode = settingsData?.target_filters?.ultrabrain_mode as UltraBrainMode | undefined;
    const activeMode: UltraBrainMode = storedMode && ULTRABRAIN_PROFILES[storedMode] ? storedMode : activeMemoryMode;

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
    activeMemoryMode = selectedMode;

    // Salva seguramente no JSONB target_filters de settings (compatível com qualquer schema do Supabase)
    try {
      const { data: existing } = await db()
        .from("settings")
        .select("id, target_filters")
        .limit(1)
        .maybeSingle();

      const updatedFilters = {
        ...(existing?.target_filters || {}),
        ultrabrain_mode: selectedMode,
      };

      if (existing?.id) {
        await db()
          .from("settings")
          .update({
            target_filters: updatedFilters,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
      } else {
        await db()
          .from("settings")
          .insert({
            target_filters: updatedFilters,
            updated_at: new Date().toISOString(),
          });
      }
    } catch {
      // Falha secundária silenciosa: já gravado em memória de processo
    }

    return NextResponse.json({
      ok: true,
      mode: selectedMode,
      profile: ULTRABRAIN_PROFILES[selectedMode],
      message: `Modo UltraBrain alterado com sucesso para '${ULTRABRAIN_PROFILES[selectedMode].name}'.`,
    });
  } catch (e) {
    return fail(e);
  }
}
