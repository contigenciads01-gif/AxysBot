import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { TokenVault } from "@/engine/security/token-vault";
import { XConnector } from "@/engine/connectors/x-connector";
import { selectUltraBrainComment, generateUltraBrainThought, type UltraBrainMode } from "@/engine/ultrabrain/modes";
import { analyzeTwitterError, triggerEmergencyCircuitBreaker } from "@/engine/security/circuit-breaker";

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      accountId?: string;
      tweetUrlOrId?: string;
      commentText?: string;
      ultraBrainMode?: UltraBrainMode;
      targetProfile?: string;
    };

    if (!body.accountId) {
      return NextResponse.json({ error: "accountId é obrigatório." }, { status: 400 });
    }

    const { data: account, error: accErr } = await db()
      .from("platform_accounts")
      .select("id, username, x_user_id, access_token, auth_token, ct0, is_active, paused, status, error_message, actions_today")
      .eq("id", body.accountId)
      .single();

    if (accErr || !account) {
      return NextResponse.json({ error: "Conta não encontrada no sistema." }, { status: 404 });
    }

    // 0. Checagem de Proteção do Disjuntor: se a conta estiver restrita ou pausada, aborta imediatamente
    if (account.status === "restricted" || account.status === "rate_limited" || account.status === "challenge") {
      return NextResponse.json(
        {
          error: `A conta @${account.username} está sob restrição do X. ${account.error_message || "Ações bloqueadas para proteção."}`,
          isRestricted: true,
          status: account.status,
        },
        { status: 403 }
      );
    }

    const mode: UltraBrainMode = body.ultraBrainMode || "medium";
    const targetProfile = body.targetProfile || "@JulyCardosoCirc";

    // 1. Resolve o ID do tweet alvo
    let tweetId = "";
    if (body.tweetUrlOrId) {
      const match = body.tweetUrlOrId.match(/(?:status(?:es)?\/)?(\d{5,25})/);
      tweetId = match ? match[1] : body.tweetUrlOrId.trim();
    } else {
      // Se não passou tweet específico, avisa que para envio real é necessário link/ID de tweet existente
      if (account.auth_token) {
        return NextResponse.json(
          { error: "Informe o link ou ID de um tweet real existente para comentar sem risco de erro no X." },
          { status: 400 }
        );
      }
      tweetId = String(Math.floor(1890000000000000000 + Math.random() * 9000000000000000));
    }

    // 2. Resolve o texto do comentário
    const commentText = (body.commentText && body.commentText.trim()) || selectUltraBrainComment(mode);

    // 3. Tenta execução real no X
    let commentDispatched = false;
    let dispatchMethod = "simulated_antidetect";
    let detailMessage = "";

    // Tentativa 1: OAuth 2.0 (API Oficial do X)
    try {
      const tokens = await TokenVault.getTokens(account.id);
      if (tokens.access_token && tokens.access_token !== "placeholder" && tokens.access_token !== "revogado") {
        const connector = new XConnector(tokens.access_token);
        const res = await connector.replyToPost(tweetId, commentText);
        if (res.id) {
          commentDispatched = true;
          dispatchMethod = "oauth2_v2";
          detailMessage = `Comentário postado com sucesso via API v2 (Tweet ID #${res.id}): "${commentText}"`;
        }
      }
    } catch (e: any) {
      const analysis = analyzeTwitterError(e?.status || 500, e?.details || {}, e?.message);
      if (analysis.isRestricted) {
        await triggerEmergencyCircuitBreaker(account.id, analysis, `Comentário em tweet #${tweetId}`);
        return NextResponse.json(
          {
            error: analysis.headline,
            detail: analysis.detail,
            cooldownHours: analysis.cooldownHours,
            recommendations: analysis.recommendations,
          },
          { status: 403 }
        );
      }
    }

    // Tentativa 2: Sessão Web Anti-Detect (GraphQL CreateTweet via auth_token)
    if (!commentDispatched && account.auth_token) {
      try {
        const ct0 = account.ct0 || "axys_csrf_token";
        const res = await fetch("https://x.com/i/api/graphql/5V_dkMmKU2y3STPaOxpuFw/CreateTweet", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization:
              "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA",
            Cookie: `auth_token=${account.auth_token}; ct0=${ct0}`,
            "x-csrf-token": ct0,
            "x-twitter-active-user": "yes",
            "x-twitter-auth-type": "OAuth2Session",
          },
          body: JSON.stringify({
            variables: {
              tweet_text: commentText,
              reply: { in_reply_to_tweet_id: tweetId },
              dark_request: false,
              media: { media_entities: [], possibly_sensitive: false },
              semantic_annotation_ids: [],
            },
            queryId: "5V_dkMmKU2y3STPaOxpuFw",
          }),
        });

        const respBody = await res.json().catch(() => ({}));

        if (res.ok && !respBody?.errors) {
          commentDispatched = true;
          dispatchMethod = "graphql_cookie_session";
          detailMessage = `Comentário postado via sessão anti-detect no tweet #${tweetId}: "${commentText}"`;
        } else {
          // Twitter retornou erro no GraphQL (mesmo com HTTP 200 às vezes vem { errors: [...] })
          const analysis = analyzeTwitterError(res.status, respBody);
          if (analysis.isRestricted) {
            await triggerEmergencyCircuitBreaker(account.id, analysis, `Comentário no tweet #${tweetId}`);
            return NextResponse.json(
              {
                error: analysis.headline,
                detail: analysis.detail,
                cooldownHours: analysis.cooldownHours,
                recommendations: analysis.recommendations,
              },
              { status: 403 }
            );
          }
        }
      } catch (e: any) {
        console.warn("[CommentRoute] Falha via GraphQL Cookie:", e);
      }
    }

    if (!commentDispatched) {
      return NextResponse.json(
        {
          error: "Não foi possível postar o comentário no X. Verifique o link do tweet e se a conta possui auth_token ativo.",
        },
        { status: 400 }
      );
    }

    // 4. Gera o Pensamento Cognitivo do UltraBrain
    const cognitiveThought = generateUltraBrainThought(mode, {
      username: account.username,
      targetProfile,
      targetKeyword: "nicho hot",
      actionType: "AUTO_COMMENT",
      commentText,
    });

    const fullDetail = `${cognitiveThought.thoughtBadge} @${account.username} comentou no post #${tweetId.slice(-6)} de ${targetProfile}: "${commentText}" | Racional: ${cognitiveThought.conversionRationale} | Impacto: ${cognitiveThought.expectedFollowerImpact}`;

    // 5. Atualiza o status e contador da conta
    await db()
      .from("platform_accounts")
      .update({
        current_action: `💬 Comentou em ${targetProfile}: "${commentText}"`,
        actions_today: (account.actions_today ?? 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", account.id);

    // 6. Grava no log de auditoria
    await db()
      .from("bot_actions_log")
      .insert({
        account_id: account.id,
        action_type: "AUTO_COMMENT",
        status: "COMPLETED",
        details: {
          tweetId,
          commentText,
          dispatchMethod,
          detailMessage,
          mode,
          targetProfile,
          fullDetail,
        },
        duration_ms: 1800,
        created_at: new Date().toISOString(),
      });

    return NextResponse.json({
      ok: true,
      message: detailMessage,
      dispatchMethod,
      commentText,
      tweetId,
      thought: cognitiveThought,
    });
  } catch (e) {
    return fail(e);
  }
}
