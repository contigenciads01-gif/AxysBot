import "server-only";
import { db } from "@/lib/supabase";
import { PlatformAccount } from "../types";

export interface RestrictionAnalysis {
  isRestricted: boolean;
  type: "CLEAN" | "WRITE_BLOCK" | "RATE_LIMIT" | "CHALLENGE" | "DAILY_LIMIT" | "SUSPENDED" | "SESSION_EXPIRED" | "UNKNOWN_RESTRICTION";
  code?: number | string;
  headline: string;
  detail: string;
  cooldownHours: number;
  recommendations: string[];
}

/**
 * Analisador de Erros do X/Twitter: decodifica códigos de erro da API e do GraphQL
 * para identificar imediatamente quando a conta tomou restrição temporária, shadowban ou bloqueio de escrita.
 */
export function analyzeTwitterError(
  status: number,
  responseBody: any,
  rawText?: string
): RestrictionAnalysis {
  const bodyStr = typeof responseBody === "string" ? responseBody : JSON.stringify(responseBody || {});
  const text = (rawText || bodyStr).toLowerCase();

  // 1. Extração de códigos internos da API do Twitter (errors array)
  let errorCode: number | string | undefined = undefined;
  let errorMessage: string = "";

  if (responseBody?.errors && Array.isArray(responseBody.errors) && responseBody.errors.length > 0) {
    errorCode = responseBody.errors[0]?.code;
    errorMessage = responseBody.errors[0]?.message || "";
  } else if (responseBody?.error) {
    errorMessage = typeof responseBody.error === "string" ? responseBody.error : JSON.stringify(responseBody.error);
  }

  // 2. Classificação de Restrições Específicas do X

  // Código 226: Anti-Automação / Spam Filter (Ação Bloqueada)
  if (errorCode === 226 || text.includes("might be automated") || text.includes("looks like it might be automated")) {
    return {
      isRestricted: true,
      type: "WRITE_BLOCK",
      code: 226,
      headline: "Filtro de Automação do X Acionado (Erro 226)",
      detail:
        "O Twitter/X identificou padrões repetitivos ou velocidade não humana e bloqueou temporariamente ações de escrita (curtidas/comentários).",
      cooldownHours: 24,
      recommendations: [
        "Mantenha o bot 100% pausado por 24 horas para expirar o flag temporário.",
        "Acesse a conta pelo app oficial do celular e navegue como lurker (apenas lendo) por 5 a 10 minutos.",
        "Não force novos comentários nem curtidas até o fim do período de descanso.",
      ],
    };
  }

  // Código 326: Conta Bloqueada Temporariamente / Desafio de Segurança
  if (errorCode === 326 || text.includes("temporarily locked") || text.includes("protect our users from spam")) {
    return {
      isRestricted: true,
      type: "CHALLENGE",
      code: 326,
      headline: "Conta Temporariamente Travada pelo X (Erro 326)",
      detail:
        "O X pausou a conta por segurança para exigir confirmação de e-mail, telefone ou verificação humana (Arkose).",
      cooldownHours: 48,
      recommendations: [
        "Abra o navegador oficial ou o app do celular e faça login na conta.",
        "Conclua a verificação solicitada pelo Twitter (código de SMS ou captcha).",
        "Após desbloquear no app oficial, aguarde 2 horas antes de reativar qualquer automação suave.",
      ],
    };
  }

  // Código 185: Limite Diário de Ações Excedido
  if (errorCode === 185 || text.includes("daily status update limit") || text.includes("user is over daily")) {
    return {
      isRestricted: true,
      type: "DAILY_LIMIT",
      code: 185,
      headline: "Limite Diário de Publicações do X Excedido (Erro 185)",
      detail:
        "O limite de tweets ou interações do plano/conta foi atingido nas últimas 24 horas. O X bloqueia novas ações até a virada de ciclo.",
      cooldownHours: 24,
      recommendations: [
        "Aguarde o reset da cota diária do Twitter (geralmente às 21h GMT-3).",
        "Reduza a frequência para sessões humanas curtas (3 a 4 por dia).",
      ],
    };
  }

  // Código 64: Conta Suspensa
  if (errorCode === 64 || text.includes("account is suspended") || text.includes("suspended")) {
    return {
      isRestricted: true,
      type: "SUSPENDED",
      code: 64,
      headline: "Conta Suspensa pelo X (Erro 64)",
      detail: "O X aplicou suspensão direta na conta. A conta não pode realizar leitura nem escrita.",
      cooldownHours: 72,
      recommendations: [
        "Acesse twitter.com/login e verifique o aviso de suspensão.",
        "Envie uma contestação (appeal) formal pelo suporte do X.",
      ],
    };
  }

  // HTTP 429: Rate Limit
  if (status === 429 || text.includes("rate limit") || text.includes("too many requests")) {
    return {
      isRestricted: true,
      type: "RATE_LIMIT",
      code: 429,
      headline: "Rate Limit Excedido no X (HTTP 429)",
      detail: "Muitas requisições enviadas em curto intervalo. O X bloqueou o IP/token temporariamente.",
      cooldownHours: 4,
      recommendations: [
        "Aguarde 4 horas de silêncio absoluto para o reset da janela de rate limit.",
        "Não realize disparos repetidos.",
      ],
    };
  }

  // HTTP 401: Sessão Expirada / Credenciais Desconectadas
  if (status === 401 || text.includes("unauthorized") || text.includes("invalid token")) {
    return {
      isRestricted: true,
      type: "SESSION_EXPIRED",
      code: 401,
      headline: "Sessão ou Token Expirado no X (HTTP 401)",
      detail: "O cookie auth_token ou token de acesso foi invalidado pelo X ou expirou.",
      cooldownHours: 0,
      recommendations: [
        "Atualize os cookies de sessão (auth_token e ct0) ou refaça o login de 1-clique.",
      ],
    };
  }

  // HTTP 403 Genérico (Forbidden / Action Block)
  if (status === 403 || text.includes("forbidden") || text.includes("not permitted")) {
    return {
      isRestricted: true,
      type: "WRITE_BLOCK",
      code: 403,
      headline: "Ação de Escrita Bloqueada pelo X (HTTP 403)",
      detail:
        errorMessage ||
        "O X rejeitou a ação de interação. A conta está com restrição temporária de curtidas ou comentários.",
      cooldownHours: 24,
      recommendations: [
        "Mantenha a conta em repouso por 24 horas.",
        "Evite automação imediata para restaurar a reputação da conta no algoritmo do X.",
      ],
    };
  }

  return {
    isRestricted: false,
    type: "CLEAN",
    headline: "Conta Saudável",
    detail: "Nenhuma restrição detectada no X.",
    cooldownHours: 0,
    recommendations: [],
  };
}

/**
 * Disjuntor de Emergência: chamado imediatamente quando qualquer rota do bot
 * detecta uma restrição do X. Congela a conta na hora para impedir que o ban vire permanente.
 */
export async function triggerEmergencyCircuitBreaker(
  accountId: string,
  analysis: RestrictionAnalysis,
  contextAction?: string
): Promise<void> {
  const now = new Date();
  const cooldownUntil = new Date(now.getTime() + analysis.cooldownHours * 60 * 60 * 1000);

  const statusLabel =
    analysis.type === "SUSPENDED"
      ? "die"
      : analysis.type === "CHALLENGE"
      ? "challenge"
      : analysis.type === "RATE_LIMIT"
      ? "rate_limited"
      : "restricted";

  const formattedMsg = `🚨 [DISJUNTOR ATIVADO] ${analysis.headline}: ${analysis.detail} (Cooldown protetor até ${cooldownUntil.toLocaleDateString("pt-BR")} às ${cooldownUntil.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })})`;

  try {
    // 1. Atualiza a conta no banco: pausa e marca o status de restrição
    await db()
      .from("platform_accounts")
      .update({
        status: statusLabel,
        paused: true,
        error_message: formattedMsg,
        last_error_at: now.toISOString(),
        current_action: `🚨 CONTA EM REPOUSO PROTETOR: ${analysis.headline}`,
        updated_at: now.toISOString(),
      })
      .eq("id", accountId);

    // 2. Grava evento crítico no log de ações
    await db()
      .from("bot_actions_log")
      .insert({
        account_id: accountId,
        action_type: "CIRCUIT_BREAKER_TRIGGERED",
        status: "RESTRICTED",
        details: {
          headline: analysis.headline,
          detail: analysis.detail,
          code: analysis.code,
          type: analysis.type,
          cooldownHours: analysis.cooldownHours,
          cooldownUntil: cooldownUntil.toISOString(),
          contextAction: contextAction || "Ação de interação no X",
          recommendations: analysis.recommendations,
        },
        duration_ms: 0,
        created_at: now.toISOString(),
      });
  } catch (err) {
    console.error("[CircuitBreaker] Falha ao registrar disjuntor de emergência:", err);
  }
}

/**
 * Raio-X Diagnóstico Profundo: testa de verdade o status da conta no X
 * (não apenas oEmbed, mas checando endpoint oficial de autenticação e histórico recente).
 */
export async function probeAccountRestriction(account: PlatformAccount): Promise<RestrictionAnalysis> {
  const username = account.username;

  // 1. Checagem inicial: Se a conta já está marcada como restrita, calcula o tempo restante de cooldown
  if (account.status === "restricted" || account.status === "rate_limited" || account.status === "challenge") {
    if (account.last_error_at) {
      const lastErr = new Date(account.last_error_at).getTime();
      const elapsedHours = (Date.now() - lastErr) / (1000 * 60 * 60);
      const targetCooldown = account.status === "rate_limited" ? 4 : 24;
      const remainingHours = Math.max(0, +(targetCooldown - elapsedHours).toFixed(1));

      if (remainingHours > 0) {
        return {
          isRestricted: true,
          type: account.status === "rate_limited" ? "RATE_LIMIT" : "WRITE_BLOCK",
          headline: `Restrição do X Ativa (${account.status.toUpperCase()})`,
          detail: account.error_message || "A conta ainda está cumprindo o período de silêncio protetor de 24h.",
          cooldownHours: remainingHours,
          recommendations: [
            `Aguarde mais ${remainingHours}h de silêncio total para que os filtros de spam do X resetem.`,
            "Não faça curtidas nem comentários antes desse prazo.",
            "Você pode navegar manualmente no app do celular sem fazer ações de escrita.",
          ],
        };
      }
    }
  }

  // 2. Teste via API de Verificação de Credenciais do X (se tiver auth_token ou access_token)
  if (account.auth_token) {
    try {
      const ct0 = account.ct0 || "axys_csrf_token";
      const res = await fetch("https://x.com/i/api/1.1/account/verify_credentials.json", {
        headers: {
          Authorization:
            "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA",
          Cookie: `auth_token=${account.auth_token}; ct0=${ct0}`,
          "x-csrf-token": ct0,
          "x-twitter-active-user": "yes",
          "x-twitter-auth-type": "OAuth2Session",
        },
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const analysis = analyzeTwitterError(res.status, body);
        if (analysis.isRestricted) {
          await triggerEmergencyCircuitBreaker(account.id, analysis, "Raio-X verify_credentials");
          return analysis;
        }
      }
    } catch {
      // Ignora falha de rede temporária
    }
  }

  // 3. Teste via oEmbed público (detecta se a conta foi suspensa ou apagada)
  try {
    const oembedRes = await fetch(`https://publish.twitter.com/oembed?url=https://x.com/${username}`);
    if (oembedRes.status === 404) {
      const suspAnalysis: RestrictionAnalysis = {
        isRestricted: true,
        type: "SUSPENDED",
        code: 404,
        headline: "Perfil Inexistente ou Suspenso (404 no X)",
        detail: `O perfil @${username} não foi encontrado publicamente no X. A conta pode ter sido suspensa ou alterou de @.`,
        cooldownHours: 72,
        recommendations: [
          "Verifique se o @ da conta foi alterado.",
          "Tente entrar no Twitter pelo navegador para verificar se há suspensão permanente.",
        ],
      };
      await triggerEmergencyCircuitBreaker(account.id, suspAnalysis, "Raio-X oEmbed");
      return suspAnalysis;
    }
  } catch {
    // Falha silenciosa de oEmbed
  }

  // Conta limpa
  return {
    isRestricted: false,
    type: "CLEAN",
    headline: "Conta Saudável e Desbloqueada",
    detail: "A conta não possui restrições ativas detectadas no momento.",
    cooldownHours: 0,
    recommendations: [
      "Opere apenas no Modo Humano Estocástico (Sessões Esporádicas de Celular).",
      "Mantenha 90% do tempo em leitura e rolagem para blindar seu trust score.",
    ],
  };
}
