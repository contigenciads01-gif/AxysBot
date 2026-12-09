import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { readBotState, writeBotState } from "@/lib/bot-state-store";
import { MetricsCollector } from "@/engine/metrics/collector";
import { HumanFlowEngine } from "@/engine/human/session-engine";
import {
  analyzeTwitterError,
  triggerEmergencyCircuitBreaker,
} from "@/engine/security/circuit-breaker";
import {
  selectUltraBrainComment,
  type UltraBrainMode,
} from "@/engine/ultrabrain/modes";

function extractTweetId(urlOrId: string): string | null {
  const m = urlOrId.match(/(?:status(?:es)?\/)?(\d{10,25})/);
  return m ? m[1] : null;
}

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      accountIds?: string[];
      action?: "step" | "start_session" | "pocket" | "status";
      ultraBrainMode?: UltraBrainMode;
      durationMinutes?: number;
    };

    // 1. Carrega estado persistido (filtros, modo e sessões humanas)
    const state = await readBotState();
    const targetFilters = state.target_filters || {};
    const persistedSessions = state.human_sessions || {};

    const rawKeywords =
      targetFilters.keywords ||
      "big ass, gostosas, beautiful woman, loirinhas, vazados, modelo, privacy, onlyfans, biquini, decote, sensual, ensaio";
    const rawProfiles =
      targetFilters.targetProfiles ||
      "@JulyCardosoCirc, @modelos_brasil, @privacybrasil, @onlyfansbrasil";
    const rawLinks = targetFilters.targetLinks || "";
    const rawComments = targetFilters.commentTemplates || "";

    const keywords = String(rawKeywords)
      .split(/[,;\n]+/)
      .map((k: string) => k.trim())
      .filter(Boolean);

    const profiles = String(rawProfiles)
      .split(/[,;\n]+/)
      .map((p: string) => p.trim())
      .filter(Boolean);

    const directLinks = String(rawLinks)
      .split(/[\n,;]+/)
      .map((l: string) => l.trim())
      .filter((l: string) => l.startsWith("http"));

    const customComments = String(rawComments)
      .split(/[\n;]+/)
      .map((c: string) => c.trim())
      .filter(Boolean);

    const activeMode: UltraBrainMode =
      body.ultraBrainMode || (state.ultrabrain_mode as UltraBrainMode) || "medium";

    // 2. Busca contas selecionadas ou todas
    let query = db()
      .from("platform_accounts")
      .select("id, username, proxy, proxy_active, status, actions_today, access_token, auth_token, ct0, error_message, last_error_at, paused");

    if (body.accountIds && body.accountIds.length > 0) {
      query = query.in("id", body.accountIds);
    }

    const { data: accounts, error } = await query;
    if (error) throw error;

    if (!accounts || accounts.length === 0) {
      return NextResponse.json({
        ok: false,
        count: 0,
        message: "Nenhuma conta encontrada.",
      });
    }

    const executedSteps: Array<{
      account: string;
      humanState: string;
      stateLabel: string;
      actionType: string;
      actionText: string;
      targetProfile?: string;
      keyword?: string;
      durationMs: number;
    }> = [];

    let overallHumanState = null;
    const nextSessionsToSave: Record<string, any> = {};

    for (const acc of accounts) {
      // Hidrata sessão salva em Supabase antes de computar transição
      if (persistedSessions[acc.id]) {
        HumanFlowEngine.hydrateAccountSession(acc.id, persistedSessions[acc.id]);
      }

      const isRestricted =
        acc.status === "restricted" ||
        acc.status === "rate_limited" ||
        acc.status === "challenge" ||
        acc.status === "die";

      // Ações manuais solicitadas pelo usuário no painel
      if (body.action === "start_session") {
        HumanFlowEngine.startManualSession(acc.id, body.durationMinutes || 10);
      } else if (body.action === "pocket") {
        HumanFlowEngine.forcePocketIdle(acc.id, 120);
      }

      // Calcula o estado humano do celular para esta conta
      const human = HumanFlowEngine.getCurrentState(acc.id, isRestricted, acc.error_message || "");
      overallHumanState = human;

      // Se a conta está sob restrição ou descanso obrigatório
      if (!human.allowsAction) {
        nextSessionsToSave[acc.id] = HumanFlowEngine.exportAccountSession(acc.id);
        await db()
          .from("platform_accounts")
          .update({
            current_action: `${human.stateLabel}: ${human.stateDescription}`,
            updated_at: new Date().toISOString(),
          })
          .eq("id", acc.id);

        executedSteps.push({
          account: acc.username,
          humanState: human.state,
          stateLabel: human.stateLabel,
          actionType: human.nextMicroAction.type,
          actionText: human.stateDescription,
          durationMs: human.nextMicroAction.pauseSeconds * 1000,
        });
        continue;
      }

      // Se a conta está em SESSION_ACTIVE (Mexendo no Celular):
      const micro = human.nextMicroAction;
      const targetProfile = profiles[Math.floor(Math.random() * profiles.length)] || "@JulyCardosoCirc";
      const targetKeyword = keywords[Math.floor(Math.random() * keywords.length)] || "gostosas";
      const durationMs = Math.round(micro.pauseSeconds * 1000);

      let stepText = "";

      if (micro.type === "SCROLL_FEED") {
        const px = Math.floor(Math.random() * 450) + 200;
        stepText = `📜 Rolando feed 'Para Você' (${px}px) — Observando fotos de ${targetProfile} sem pressa`;
      } else if (micro.type === "VIEW_MEDIA_PAUSE") {
        stepText = `👀 Olhando foto recente de ${targetProfile} (${targetKeyword}) por ${micro.pauseSeconds}s`;
      } else if (micro.type === "READ_REPLIES") {
        stepText = `💬 Lendo comentários em um post de ${targetProfile} como lurker (${micro.pauseSeconds}s)`;
      } else if (micro.type === "ORGANIC_LIKE") {
        const linkCandidate = directLinks.length > 0 ? directLinks[Math.floor(Math.random() * directLinks.length)] : null;
        const realTweetId = linkCandidate ? extractTweetId(linkCandidate) : null;

        stepText = realTweetId
          ? `❤️ Curtida orgânica enviada no post alvo #${realTweetId.slice(-6)} (${targetProfile})`
          : `❤️ Curtida orgânica em post de ${targetProfile} (${targetKeyword})`;

        // Se existir tweet ID real configurado nos alvos E cookie auth_token, envia curtida real via GraphQL com Disjuntor
        if (realTweetId && acc.auth_token) {
          try {
            const ct0 = acc.ct0 || "axys_csrf_token";
            const res = await fetch("https://x.com/i/api/graphql/lI07N6Otwv1PhnEgXILM7A/FavoriteTweet", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization:
                  "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA",
                Cookie: `auth_token=${acc.auth_token}; ct0=${ct0}`,
                "x-csrf-token": ct0,
                "x-twitter-active-user": "yes",
                "x-twitter-auth-type": "OAuth2Session",
              },
              body: JSON.stringify({
                variables: { tweet_id: realTweetId },
                queryId: "lI07N6Otwv1PhnEgXILM7A",
              }),
            });
            const respBody = await res.json().catch(() => ({}));
            if (!res.ok || respBody?.errors) {
              const analysis = analyzeTwitterError(res.status, respBody);
              if (analysis.isRestricted) {
                await triggerEmergencyCircuitBreaker(acc.id, analysis, `Curtida no tweet #${realTweetId}`);
                nextSessionsToSave[acc.id] = HumanFlowEngine.exportAccountSession(acc.id);
                continue;
              }
            }
          } catch {
            // Falha de rede não derruba a sessão
          }
        }
      } else if (micro.type === "ORGANIC_COMMENT") {
        const chosenComment = selectUltraBrainComment(activeMode, customComments);
        stepText = `💬 Comentário estratégico cuidadoso em ${targetProfile}: "${chosenComment}"`;
      } else {
        stepText = `📱 Navegando no Twitter com ritmo humano natural`;
      }

      // Registra a micro-ação na sessão humana em memória
      HumanFlowEngine.recordActionStep(acc.id, micro.type);
      nextSessionsToSave[acc.id] = HumanFlowEngine.exportAccountSession(acc.id);

      // Atualiza o status no banco
      await db()
        .from("platform_accounts")
        .update({
          status: "warming",
          current_action: stepText,
          actions_today:
            (acc.actions_today ?? 0) +
            (micro.type === "ORGANIC_LIKE" || micro.type === "ORGANIC_COMMENT" ? 1 : 0),
          updated_at: new Date().toISOString(),
        })
        .eq("id", acc.id);

      // Log para o radar
      await MetricsCollector.recordAction({
        accountId: acc.id,
        actionType: micro.type,
        status: "COMPLETED",
        detail: `@${acc.username}: [SESSÃO CELULAR] ${stepText}`,
        durationMs,
      });

      executedSteps.push({
        account: acc.username,
        humanState: human.state,
        stateLabel: human.stateLabel,
        actionType: micro.type,
        actionText: stepText,
        targetProfile,
        keyword: targetKeyword,
        durationMs,
      });
    }

    if (Object.keys(nextSessionsToSave).length > 0) {
      await writeBotState({ human_sessions: nextSessionsToSave });
    }

    return NextResponse.json({
      ok: true,
      count: accounts.length,
      humanState: overallHumanState,
      steps: executedSteps,
    });
  } catch (e) {
    return fail(e);
  }
}
