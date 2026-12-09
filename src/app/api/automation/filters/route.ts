import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { readBotState, writeBotState } from "@/lib/bot-state-store";

export const DEFAULT_TARGET_FILTERS = {
  keywords: "big ass, gostosas, beautiful woman, loirinhas, vazados, modelo, privacy, onlyfans, biquini, decote, sensual, ensaio",
  targetProfiles: "@JulyCardosoCirc, @modelos_brasil, @privacybrasil, @onlyfansbrasil",
  targetLinks: "",
  mirrorOwnReposts: true,
  discoveryMode: "niche" as const,
  autoLike: true,
  autoBookmark: true,
  autoRetweet: true,
  autoVisitProfile: true,
  autoComment: false,
  commentTemplates: "Maravilhosa demais! 🔥\nPerfeita essa foto! 😍\nLinda demais, acompanhando aqui! ❤️",
};

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const state = await readBotState();
    const saved = state.target_filters || {};

    return NextResponse.json({
      ok: true,
      filters: { ...DEFAULT_TARGET_FILTERS, ...saved },
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as { filters?: Record<string, unknown> };
    if (!body.filters) {
      return NextResponse.json({ error: "Filtros não informados." }, { status: 400 });
    }

    await writeBotState({ target_filters: body.filters });

    return NextResponse.json({
      ok: true,
      message: "Filtros de nicho e interação salvos com sucesso.",
    });
  } catch (e) {
    return fail(e);
  }
}
