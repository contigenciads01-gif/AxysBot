import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { TokenVault } from "@/engine/security/token-vault";
import { XConnector } from "@/engine/connectors/x-connector";
import { analyzeTwitterError, triggerEmergencyCircuitBreaker } from "@/engine/security/circuit-breaker";

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      accountId?: string;
      tweetUrlOrId?: string;
    };

    if (!body.accountId || !body.tweetUrlOrId) {
      return NextResponse.json(
        { error: "accountId e tweetUrlOrId são obrigatórios." },
        { status: 400 }
      );
    }

    // Extrai o ID numérico do tweet
    const match = body.tweetUrlOrId.match(/(?:status(?:es)?\/)?(\d{5,25})/);
    const tweetId = match ? match[1] : body.tweetUrlOrId.trim();

    if (!/^\d+$/.test(tweetId)) {
      return NextResponse.json(
        { error: "Link ou ID de tweet inválido. Deve conter o ID numérico do post no X." },
        { status: 400 }
      );
    }

    const { data: account, error: accErr } = await db()
      .from("platform_accounts")
      .select("id, username, x_user_id, access_token, auth_token, is_active, paused, status, error_message")
      .eq("id", body.accountId)
      .single();

    if (accErr || !account) {
      return NextResponse.json({ error: "Conta não encontrada no sistema." }, { status: 404 });
    }

    // 0. Checagem de Proteção do Disjuntor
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

    // 1. Tenta via OAuth 2.0 / TokenVault se tiver token configurado
    let retweetDone = false;
    let detailMessage = "";

    try {
      const tokens = await TokenVault.getTokens(account.id);
      if (tokens.access_token && tokens.access_token !== "placeholder" && tokens.access_token !== "revogado") {
        const connector = new XConnector(tokens.access_token);
        const res = await connector.repost(account.x_user_id, tweetId);
        retweetDone = res.retweeted;
        detailMessage = `Retweet oficial executado no tweet #${tweetId} via API v2.`;
      }
    } catch (e: any) {
      const analysis = analyzeTwitterError(e?.status || 500, e?.details || {}, e?.message);
      if (analysis.isRestricted) {
        await triggerEmergencyCircuitBreaker(account.id, analysis, `Retweet no tweet #${tweetId}`);
        return NextResponse.json(
          {
            error: analysis.headline,
            detail: analysis.detail,
            cooldownHours: analysis.cooldownHours,
          },
          { status: 403 }
        );
      }
    }

    // 2. Se não foi via API v2, tenta via Cookie auth_token (GraphQL)
    if (!retweetDone && account.auth_token) {
      try {
        const ct0 = "axys_csrf_token";
        const res = await fetch("https://x.com/i/api/graphql/ojPdsZsimohLofAUjcOTcw/CreateRetweet", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA",
            Cookie: `auth_token=${account.auth_token}; ct0=${ct0}`,
            "x-csrf-token": ct0,
            "x-twitter-active-user": "yes",
            "x-twitter-auth-type": "OAuth2Session",
          },
          body: JSON.stringify({
            variables: { tweet_id: tweetId, dark_request: false },
            queryId: "ojPdsZsimohLofAUjcOTcw",
          }),
        });

        const respBody = await res.json().catch(() => ({}));

        if (res.ok && !respBody?.errors) {
          retweetDone = true;
          detailMessage = `Retweet executado com sucesso no post #${tweetId} via sessão da conta.`;
        } else {
          const analysis = analyzeTwitterError(res.status, respBody);
          if (analysis.isRestricted) {
            await triggerEmergencyCircuitBreaker(account.id, analysis, `Retweet no tweet #${tweetId}`);
            return NextResponse.json(
              {
                error: analysis.headline,
                detail: analysis.detail,
                cooldownHours: analysis.cooldownHours,
              },
              { status: 403 }
            );
          }
        }
      } catch (e: any) {
        console.error("Erro no GraphQL CreateRetweet:", e);
      }
    }

    // 3. Se não tem credenciais válidas ativas
    if (!retweetDone) {
      return NextResponse.json(
        {
          error: "Não foi possível retuitar. Verifique se o link é válido e se a conta possui auth_token ativo.",
        },
        { status: 400 }
      );
    }

    // 4. Grava no log de auditoria
    await db()
      .from("bot_actions_log")
      .insert({
        account_id: account.id,
        action_type: "AUTO_RETWEET",
        status: "COMPLETED",
        details: { tweetId, detail: detailMessage },
        duration_ms: 1200,
        created_at: new Date().toISOString(),
      });

    // 5. Atualiza a última ação na conta
    await db()
      .from("platform_accounts")
      .update({
        current_action: `🔁 Retweetou publicação #${tweetId}`,
        updated_at: new Date().toISOString(),
      })
      .eq("id", account.id);

    return NextResponse.json({
      ok: true,
      message: detailMessage,
      tweetId,
    });
  } catch (e) {
    return fail(e);
  }
}
