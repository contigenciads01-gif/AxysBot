import "server-only";
import { db } from "@/lib/supabase";

export interface BotPersistedConfig {
  target_filters?: Record<string, any>;
  ultrabrain_mode?: string;
  cadence?: Record<string, any>;
  human_sessions?: Record<string, any>;
}

const SNAPSHOT_ACTION = "__BOT_STATE_SNAPSHOT__";

const g = globalThis as typeof globalThis & { __axysBotState?: BotPersistedConfig };
function getMemCache(): BotPersistedConfig {
  if (!g.__axysBotState) g.__axysBotState = {};
  return g.__axysBotState;
}
function setMemCache(next: BotPersistedConfig): BotPersistedConfig {
  g.__axysBotState = next;
  return next;
}

/**
 * Lê a configuração persistida do bot (filtros, modo ultrabrain, cadência e sessões humanas).
 * Tenta `settings.target_filters` (usando PK account_id) e faz fallback seguro para
 * snapshot em `bot_actions_log` + cache em memória global, garantindo funcionamento em
 * qualquer schema do Supabase sem erros de coluna inexistente.
 */
export async function readBotState(): Promise<BotPersistedConfig> {
  // 1. Tenta settings.target_filters primeiro
  try {
    const { data, error } = await db()
      .from("settings")
      .select("account_id, target_filters")
      .limit(1)
      .maybeSingle();

    if (!error && data && data.target_filters && typeof data.target_filters === "object") {
      return setMemCache({ ...getMemCache(), ...data.target_filters });
    }
  } catch {
    // coluna target_filters pode não existir neste schema; usa fallback abaixo
  }

  // 2. Fallback: último snapshot salvo em bot_actions_log
  try {
    const { data: snap } = await db()
      .from("bot_actions_log")
      .select("detail")
      .eq("action_type", SNAPSHOT_ACTION)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (snap?.detail) {
      const parsed = JSON.parse(snap.detail) as BotPersistedConfig;
      return setMemCache({ ...getMemCache(), ...parsed });
    }
  } catch {
    // ignora se vazio ou inválido
  }

  return getMemCache();
}

/**
 * Grava alterações parciais no estado persistido do bot de forma atômica e segura.
 */
export async function writeBotState(patch: Partial<BotPersistedConfig>): Promise<BotPersistedConfig> {
  const current = await readBotState();
  const next: BotPersistedConfig = {
    ...current,
    ...patch,
    target_filters: patch.target_filters
      ? { ...(current.target_filters ?? {}), ...patch.target_filters }
      : current.target_filters,
    human_sessions: patch.human_sessions
      ? { ...(current.human_sessions ?? {}), ...patch.human_sessions }
      : current.human_sessions,
  };
  g.__axysBotState = next;

  // 1. Tenta gravar em settings.target_filters
  try {
    const { data: existing, error: selErr } = await db()
      .from("settings")
      .select("account_id, target_filters")
      .limit(1)
      .maybeSingle();

    if (!selErr && existing?.account_id) {
      const { error: updErr } = await db()
        .from("settings")
        .update({
          target_filters: { ...(existing.target_filters ?? {}), ...next },
          updated_at: new Date().toISOString(),
        })
        .eq("account_id", existing.account_id);
      if (!updErr) return next;
    }
  } catch {
    // fallback abaixo
  }

  // 2. Fallback: persiste snapshot na tabela bot_actions_log (vinculado à 1ª conta existente)
  try {
    const { data: acc } = await db()
      .from("platform_accounts")
      .select("id")
      .limit(1)
      .maybeSingle();

    if (acc?.id) {
      await db().from("bot_actions_log").insert({
        account_id: acc.id,
        platform: "x",
        action_type: SNAPSHOT_ACTION,
        status: "COMPLETED",
        detail: JSON.stringify(next).slice(0, 1950),
        duration_ms: 0,
        created_at: new Date().toISOString(),
      });
    }
  } catch {
    // mantém cache em memória se ainda não houver contas no banco
  }

  return next;
}
