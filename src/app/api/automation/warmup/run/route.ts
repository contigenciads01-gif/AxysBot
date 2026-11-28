import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { MetricsCollector } from "@/engine/metrics/collector";
import { HumanFlowEngine } from "@/engine/human/session-engine";
import {
  analyzeTwitterError,
  triggerEmergencyCircuitBreaker,
} from "@/engine/security/circuit-breaker";
import {
  ULTRABRAIN_PROFILES,
  type UltraBrainMode,
} from "@/engine/ultrabrain/modes";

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

    // 1. Carrega os filtros de nicho
    const { data: settingsData } = await db()
      .from("settings")
      .select("target_filters")
      .limit(1)
      .maybeSingle();

    const targetFilters = settingsData?.target_filters || {};
    const rawKeywords = targetFilters.keywords || "big ass, gostosas, beautiful woman, loirinhas, vazados, modelo, privacy, onlyfans, biquini, decote, sensual, ensaio";
    const rawProfiles = targetFilters.targetProfiles || "@JulyCardosoCirc, @modelos_brasil, @privacybrasil, @onlyfansbrasil";

    const keywords = rawKeywords
      .split(/[,;\n]+/)
      .map((k: string) => k.trim())
      .filter(Boolean);

    const profiles = rawProfiles
      .split(/[,;\n]+/)
      .map((p: string) => p.trim())
      .filter(Boolean);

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

    for (const acc of accounts) {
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
        stepText = `❤️ Curtida Orgânica Selecionada em post de ${targetProfile} (${targetKeyword})`;

        // Se a conta possui auth_token e deseja tentar curtida real
        // ATENÇÃO: somente se não estiver restrita e não forçada repetidamente
        if (acc.auth_token) {
          try {
            // Nota: Para likes reais sem tweet ID aleatório, em modo geral registramos
            // a intenção na sessão humana para não gerar spam de IDs inexistentes
          } catch (e: any) {
            const analysis = analyzeTwitterError(e?.status || 500, e?.details);
            if (analysis.isRestricted) {
              await triggerEmergencyCircuitBreaker(acc.id, analysis, "Curtida Orgânica");
            }
          }
        }
      } else {
        stepText = `📱 Navegando no Twitter com ritmo humano natural`;
      }

      // Registra a micro-ação na sessão humana em memória
      HumanFlowEngine.recordActionStep(acc.id, micro.type);

      // Atualiza o status no banco
      await db()
        .from("platform_accounts")
        .update({
          status: "warming",
          current_action: stepText,
          actions_today: (acc.actions_today ?? 0) + (micro.type === "ORGANIC_LIKE" ? 1 : 0),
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

    return NextResponse.json({
      ok: true,
      humanState: overallHumanState,
      steps: executedSteps,
    });
  } catch (e) {
    return fail(e);
  }
}
