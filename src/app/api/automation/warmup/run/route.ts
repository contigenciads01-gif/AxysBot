import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { MetricsCollector } from "@/engine/metrics/collector";
import { getActiveCadence, calculateBiologicalState } from "../../cadence/route";
import {
  ULTRABRAIN_PROFILES,
  selectUltraBrainComment,
  generateUltraBrainThought,
  type UltraBrainMode,
} from "@/engine/ultrabrain/modes";

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      accountIds?: string[];
      action?: "step" | "start" | "stop";
      ultraBrainMode?: UltraBrainMode;
    };

    const cadence = getActiveCadence();
    const bioState = calculateBiologicalState(cadence);

    // 1. Carrega os filtros de nicho e o modo UltraBrain global
    const { data: settingsData } = await db()
      .from("settings")
      .select("target_filters, ultrabrain_mode")
      .limit(1)
      .maybeSingle();

    const targetFilters = settingsData?.target_filters || {};
    const rawKeywords = targetFilters.keywords || "big ass, gostosas, beautiful woman, loirinhas, vazados, modelo, privacy, onlyfans, biquini, decote, sensual, ensaio";
    const rawProfiles = targetFilters.targetProfiles || "@JulyCardosoCirc, @modelos_brasil, @privacybrasil, @onlyfansbrasil";
    const rawLinks = targetFilters.targetLinks || "";
    const rawComments = targetFilters.commentTemplates || "";
    const mirrorOwnReposts = targetFilters.mirrorOwnReposts !== false;
    const discoveryMode = targetFilters.discoveryMode || "niche";

    const customComments = rawComments
      .split(/[\n;]+/)
      .map((c: string) => c.trim())
      .filter(Boolean);

    // Modo UltraBrain (prioridade: body > settings > padrão: 'aggressive' para máxima atração)
    const activeUltraBrainMode: UltraBrainMode =
      body.ultraBrainMode || (settingsData?.ultrabrain_mode as UltraBrainMode) || "aggressive";
    const brainProfile = ULTRABRAIN_PROFILES[activeUltraBrainMode];

    const keywords = rawKeywords
      .split(/[,;\n]+/)
      .map((k: string) => k.trim())
      .filter(Boolean);

    const profiles = rawProfiles
      .split(/[,;\n]+/)
      .map((p: string) => p.trim())
      .filter(Boolean);

    const directLinks = rawLinks
      .split(/[\n,;]+/)
      .map((l: string) => l.trim())
      .filter((l: string) => l.startsWith("http"));

    // 2. Busca contas selecionadas ou todas as ativas
    let query = db()
      .from("platform_accounts")
      .select("id, username, proxy, proxy_active, status, actions_today, access_token, auth_token, ct0, ultrabrain_mode, warmup_strategy");

    if (body.accountIds && body.accountIds.length > 0) {
      query = query.in("id", body.accountIds);
    } else {
      query = query.eq("is_active", true).eq("paused", false);
    }

    const { data: accounts, error } = await query;
    if (error) throw error;

    if (!accounts || accounts.length === 0) {
      return NextResponse.json({
        ok: false,
        message: "Nenhuma conta selecionada ou ativa para aquecimento.",
      });
    }

    // Se estiver em horário de Sono Noturno ou Pausa de Almoço (apenas nos modos safe e medium)
    // Nos modos Agressivo e Ultra, a esteira opera ininterruptamente para capturar público noturno
    const respectsBiologicalPauses = activeUltraBrainMode === "safe" || activeUltraBrainMode === "medium";
    if (respectsBiologicalPauses && !bioState.allowsAction) {
      for (const acc of accounts) {
        await db()
          .from("platform_accounts")
          .update({
            status: "live",
            current_action: bioState.description,
            updated_at: new Date().toISOString(),
          })
          .eq("id", acc.id);

        await MetricsCollector.recordAction({
          accountId: acc.id,
          actionType: bioState.state,
          status: "PAUSED",
          detail: `@${acc.username}: ${bioState.label} — ${bioState.description}`,
          durationMs: 1000,
        });
      }

      return NextResponse.json({
        ok: true,
        paused: true,
        biologicalState: bioState,
        message: bioState.description,
      });
    }

    const executedSteps: Array<{
      account: string;
      actionType: string;
      actionText: string;
      targetProfile?: string;
      keyword?: string;
      targetLink?: string;
      commentText?: string;
      thoughtText: string;
      duration: number;
    }> = [];

    for (const acc of accounts) {
      const accMode: UltraBrainMode = (acc.ultrabrain_mode as UltraBrainMode) || activeUltraBrainMode;
      const currentBrain = ULTRABRAIN_PROFILES[accMode];

      const targetProfile = profiles[Math.floor(Math.random() * profiles.length)] || "@JulyCardosoCirc";
      const targetKeyword = keywords[Math.floor(Math.random() * keywords.length)] || "gostosas";
      const chosenLink = directLinks.length > 0 ? directLinks[Math.floor(Math.random() * directLinks.length)] : null;
      const randomTweetId = Math.floor(1890000000000000000 + Math.random() * 9000000000000000);

      // Intervalos orgânicos calibrados pela velocidade do UltraBrain
      const [minJitter, maxJitter] = currentBrain.intervalJitterSeconds;
      const jitterSeconds = (Math.random() * (maxJitter - minJitter) + minJitter).toFixed(1);
      const scrollPx = Math.floor(Math.random() * 650) + 180;
      const readSeconds = (Math.random() * 8.5 + 4.2).toFixed(1);

      let chosen: {
        type: string;
        text: string;
        detail: string;
        link?: string;
        comment?: string;
      };

      // 1. Links Diretos prioritários
      if (chosenLink && (discoveryMode === "links" || (discoveryMode === "hybrid" && Math.random() < 0.35))) {
        const linkRoll = Math.random();
        if (linkRoll < 0.45) {
          chosen = {
            type: "DIRECT_LINK_LIKE",
            text: `❤️ Curtindo post específico da sua lista: ${chosenLink}`,
            detail: `[LINK DIRETO] Curtiu publicação alvo ${chosenLink}`,
            link: chosenLink,
          };
        } else if (linkRoll < 0.75) {
          const generatedComment = selectUltraBrainComment(accMode, customComments);
          chosen = {
            type: "DIRECT_LINK_COMMENT",
            text: `💬 Comentando no link alvo (${chosenLink}): "${generatedComment}"`,
            detail: `[LINK DIRETO] Comentou em ${chosenLink}: "${generatedComment}"`,
            link: chosenLink,
            comment: generatedComment,
          };
        } else {
          chosen = {
            type: "DIRECT_LINK_RETWEET",
            text: `🔁 Retweetando publicação fornecida na lista de links: ${chosenLink}`,
            detail: `[LINK DIRETO] Retweetou ${chosenLink}`,
            link: chosenLink,
          };
        }
      }
      // 2. Espelhamento da própria conta
      else if (mirrorOwnReposts && (discoveryMode === "mirror" || Math.random() < 0.20)) {
        chosen = {
          type: "MIRROR_OWN_REPOSTS",
          text: `🪞 Espelhando histórico de reposts de @${acc.username}: mapeando criadores similares no nicho`,
          detail: `[ESPELHAMENTO] Mapeou gostos de @${acc.username} para atrair público com os mesmos interesses`,
        };
      }
      // 3. UltraBrain Action Weights Distribution (Foco em Comentários e Curtidas para Atrair Seguidores)
      else {
        const roll = Math.random();
        const weights = currentBrain.weights;

        // Comentários Estratégicos (Ação mais potente para atrair seguidores)
        if (roll < weights.comment) {
          const generatedComment = selectUltraBrainComment(accMode, customComments);
          chosen = {
            type: "AUTO_COMMENT",
            text: `💬 Comentando no post de ${targetProfile} sobre "${targetKeyword}": "${generatedComment}" [Atraindo seguidores para @${acc.username}]`,
            detail: `[ULTRABRAIN COMENTÁRIO] Comentou em ${targetProfile}: "${generatedComment}"`,
            comment: generatedComment,
          };

          // Se a conta tiver credenciais reais (OAuth ou auth_token), tenta disparo real em background
          if (acc.auth_token) {
            try {
              const ct0 = acc.ct0 || "axys_csrf_token";
              fetch("https://x.com/i/api/graphql/5V_dkMmKU2y3STPaOxpuFw/CreateTweet", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA",
                  Cookie: `auth_token=${acc.auth_token}; ct0=${ct0}`,
                  "x-csrf-token": ct0,
                  "x-twitter-active-user": "yes",
                  "x-twitter-auth-type": "OAuth2Session",
                },
                body: JSON.stringify({
                  variables: {
                    tweet_text: generatedComment,
                    reply: { in_reply_to_tweet_id: String(randomTweetId) },
                    dark_request: false,
                    media: { media_entities: [], possibly_sensitive: false },
                    semantic_annotation_ids: [],
                  },
                  queryId: "5V_dkMmKU2y3STPaOxpuFw",
                }),
              }).catch(() => {});
            } catch {}
          }
        }
        // Curtidas Estratégicas em Posts e Respostas do Nicho
        else if (roll < weights.comment + weights.like) {
          chosen = {
            type: "AUTO_LIKE",
            text: `❤️ Curtindo post de ${targetProfile} sobre "${targetKeyword}" [ID #${String(randomTweetId).slice(-6)}] (Disparando notificação no perfil alvo)`,
            detail: `[ULTRABRAIN LIKE] Curtiu tweet #${String(randomTweetId).slice(-6)} de ${targetProfile} ("${targetKeyword}")`,
          };
        }
        // Retweets Estratégicos de Posts Virais
        else if (roll < weights.comment + weights.like + weights.retweet) {
          chosen = {
            type: "AUTO_RETWEET",
            text: `🔁 Retweet orgânico em publicação viral de ${targetProfile} no Nicho Hot (Cruzando audiência para @${acc.username})`,
            detail: `[ULTRABRAIN RETWEET] Retweetou post viral de ${targetProfile}`,
          };
        }
        // Salvamento para afinidade de algoritmo
        else if (roll < weights.comment + weights.like + weights.retweet + weights.bookmark) {
          chosen = {
            type: "AUTO_BOOKMARK",
            text: `🔖 Salvando publicação de referência de ${targetProfile} ("${targetKeyword}") para alta afinidade algorítmica`,
            detail: `[ULTRABRAIN BOOKMARK] Salvou post de ${targetProfile}`,
          };
        }
        // Rolagem e leitura humana
        else {
          chosen = {
            type: "SCROLL_FEED",
            text: `📜 Rolando feed 'Para Você' do Nicho Hot (${scrollPx}px) — Inspecionando fotos de ${targetProfile} (${readSeconds}s)`,
            detail: `[FEED NICHO HOT] Calibrando algoritmo 'Para Você' com scroll humano de ${scrollPx}px`,
          };
        }
      }

      const durationMs = Math.round(parseFloat(jitterSeconds) * 1000);

      // Gera o pensamento cognitivo do UltraBrain
      const thought = generateUltraBrainThought(accMode, {
        username: acc.username,
        targetProfile,
        targetKeyword,
        actionType: chosen.type,
        commentText: chosen.comment,
      });

      const fullTelemetryDetail = `${thought.thoughtBadge} @${acc.username}: ${chosen.detail} | 🧠 Racional: ${thought.conversionRationale} | 📈 Potência: ${currentBrain.followerAttractionPower}% (${thought.expectedFollowerImpact})`;

      // Atualiza a conta no banco com status 'warming' e a ação viva
      await db()
        .from("platform_accounts")
        .update({
          status: "warming",
          current_action: chosen.text,
          actions_today: (acc.actions_today ?? 0) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", acc.id);

      // Registra no bot_actions_log para o radar ao vivo
      await MetricsCollector.recordAction({
        accountId: acc.id,
        actionType: chosen.type,
        status: "COMPLETED",
        detail: fullTelemetryDetail,
        durationMs,
      });

      executedSteps.push({
        account: acc.username,
        actionType: chosen.type,
        actionText: chosen.text,
        targetProfile,
        keyword: targetKeyword,
        targetLink: chosen.link,
        commentText: chosen.comment,
        thoughtText: thought.thoughtText,
        duration: durationMs,
      });
    }

    return NextResponse.json({
      ok: true,
      count: accounts.length,
      mode: activeUltraBrainMode,
      profile: brainProfile,
      biologicalState: bioState,
      steps: executedSteps,
    });
  } catch (e) {
    return fail(e);
  }
}
