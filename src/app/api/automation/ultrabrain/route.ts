import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { readBotState, writeBotState } from "@/lib/bot-state-store";
import { ULTRABRAIN_PROFILES, type UltraBrainMode } from "@/engine/ultrabrain/modes";

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const state = await readBotState();
    const storedMode = state.ultrabrain_mode as UltraBrainMode | undefined;
    const activeMode: UltraBrainMode = storedMode && ULTRABRAIN_PROFILES[storedMode] ? storedMode : "medium";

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
    await writeBotState({ ultrabrain_mode: selectedMode });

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
