import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { AutomationService } from "@/engine/services/automation-service";
import { readBotState } from "@/lib/bot-state-store";
import { HumanFlowEngine } from "@/engine/human/session-engine";
import { isDrivePostingEnabled } from "@/lib/posting-switch";
import { driveStore, GOOGLE_DRIVE_FOLDER_POOL } from "../../drive/route";
import { adminPassword, hasSessionSecret, supabaseSecretKey, supabaseUrl } from "@/lib/env";

export interface ChecklistItem {
  id: string;
  category: "core" | "security" | "growth" | "content";
  title: string;
  description: string;
  status: "ok" | "warn" | "error";
  statusLabel: string;
  detail: string;
  actionLabel?: string;
  actionTab?: "accounts" | "radar" | "strategy" | "checklist";
  actionModal?: "filters" | "cadence" | "comment" | "manual" | "settings";
  actionHref?: string;
}

export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const [engineStatus, accounts, state] = await Promise.all([
      AutomationService.getEngineStatus(),
      AutomationService.listAccounts(),
      readBotState(),
    ]);

    // Checa tabelas principais do Supabase
    const tableChecks = await Promise.all(
      ["platform_accounts", "bot_configs", "bot_actions_log", "posts", "settings"].map(async (tbl) => {
        const { error } = await db().from(tbl).select("*").limit(1);
        return { tbl, ok: !error, err: error?.message };
      })
    );
    const failedTables = tableChecks.filter((t) => !t.ok);

    // Checa posts agendados
    const { count: scheduledPostsCount } = await db()
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "agendado");

    // Checa contas e credenciais
    const totalAccounts = accounts.length;
    const accountsWithAuth = accounts.filter(
      (a) => Boolean(a.auth_token) || (a.access_token && a.access_token !== "placeholder" && a.access_token !== "revogado")
    );
    const restrictedAccounts = accounts.filter(
      (a) => a.status === "restricted" || a.status === "rate_limited" || a.status === "challenge" || a.status === "die"
    );

    // Checa estado Human Flow da 1ª conta
    const firstAcc = accounts[0];
    if (firstAcc && state.human_sessions?.[firstAcc.id]) {
      HumanFlowEngine.hydrateAccountSession(firstAcc.id, state.human_sessions[firstAcc.id]);
    }
    const humanSample = firstAcc
      ? HumanFlowEngine.getCurrentState(
          firstAcc.id,
          restrictedAccounts.some((r) => r.id === firstAcc.id),
          firstAcc.error_message || ""
        )
      : null;

    const filters = state.target_filters || {};
    const ultraMode = state.ultrabrain_mode || "medium";
    const hasKeywords = Boolean(filters.keywords && String(filters.keywords).trim().length > 0);
    const driveTotal = Math.max(driveStore.items.length, GOOGLE_DRIVE_FOLDER_POOL.length, driveStore.totalInDrive);
    const drivePostingOn = isDrivePostingEnabled();
    const envOk = Boolean(supabaseUrl() && supabaseSecretKey() && hasSessionSecret() && adminPassword().length >= 8);
    const hasOAuthClient = Boolean(process.env.X_CLIENT_ID);

    const items: ChecklistItem[] = [
      {
        id: "db_schema",
        category: "core",
        title: "Banco de Dados & Persistência (Supabase)",
        description: "Armazena contas, logs em tempo real, agendamentos e configurações do robô.",
        status: failedTables.length === 0 ? "ok" : "error",
        statusLabel: failedTables.length === 0 ? "100% Conectado" : "Erro em Tabela",
        detail:
          failedTables.length === 0
            ? "Todas as 5 tabelas principais (contas, configs, logs, posts, settings) estão respondendo normalmente."
            : `Falha detectada em: ${failedTables.map((t) => `${t.tbl} (${t.err})`).join(", ")}.`,
      },
      {
        id: "master_engine",
        category: "core",
        title: "Motor Master do Robô",
        description: "Controla se o sistema está ligado executando ciclos ou pausado globalmente.",
        status: engineStatus.enabled ? "ok" : "warn",
        statusLabel: engineStatus.enabled ? "Ligado" : "Pausado",
        detail: engineStatus.enabled
          ? `Motor ativo monitorando ${engineStatus.total_accounts} conta(s). Última atividade: ${engineStatus.last_run_at ? new Date(engineStatus.last_run_at).toLocaleString("pt-BR") : "Aguardando sessão"}.`
          : "O interruptor geral está desligado. Ligue o robô no topo do painel quando quiser operar.",
      },
      {
        id: "accounts_auth",
        category: "core",
        title: "Contas & Tokens de Acesso no X",
        description: "Credenciais reais (auth_token + ct0 ou OAuth 2.0) necessárias para curtir, comentar e retuitar de verdade.",
        status: totalAccounts === 0 ? "error" : accountsWithAuth.length > 0 ? "ok" : "warn",
        statusLabel:
          totalAccounts === 0
            ? "Nenhuma Conta"
            : accountsWithAuth.length > 0
              ? `${accountsWithAuth.length}/${totalAccounts} Autenticada(s)`
              : "Sem Token Real",
        detail:
          totalAccounts === 0
            ? "Adicione pelo menos 1 conta para o robô operar."
            : accountsWithAuth.length > 0
              ? `${accountsWithAuth.length} conta(s) pronta(s) para ações reais no X via API/Sessão.`
              : "As contas estão cadastradas apenas com usuário/e-mail, sem auth_token ou OAuth. Adicione o token para disparar ações reais.",
        actionLabel: totalAccounts === 0 ? "Conectar Conta" : "Gerenciar Contas",
        actionTab: "accounts",
        actionModal: totalAccounts === 0 ? "manual" : undefined,
      },
      {
        id: "circuit_breaker",
        category: "security",
        title: "Disjuntor Anti-Ban & Raio-X do X",
        description: "Detecta erros 226/326/403/429 do Twitter em tempo real e congela a conta para impedir suspensão.",
        status: restrictedAccounts.length === 0 ? "ok" : "error",
        statusLabel:
          restrictedAccounts.length === 0
            ? "Blindagem Limpa"
            : `${restrictedAccounts.length} Conta(s) Restrita(s)`,
        detail:
          restrictedAccounts.length === 0
            ? "Nenhuma restrição ou shadowban detectado. Disjuntor armado e monitorando toda resposta do X."
            : `Alerta ativo em ${restrictedAccounts.map((a) => `@${a.username}`).join(", ")}. Mantenha a conta em repouso por 24h-48h e faça o Raio-X antes de retomar.`,
        actionLabel: "Ver Contas / Raio-X",
        actionTab: "accounts",
      },
      {
        id: "human_flow",
        category: "security",
        title: "Human Flow Engine (Sessões de Celular)",
        description: "Simula comportamento humano real: celular no bolso (1.5h-4h), sessões curtas (7-16 min) e 90% leitura.",
        status: "ok",
        statusLabel: humanSample ? humanSample.stateLabel.replace(/^[^\wÀ-ÿ]+\s*/, "") : "Ativo",
        detail: humanSample
          ? humanSample.stateDescription
          : "Pronto para operar assim que uma conta for conectada. Evita loops contínuos que geram bloqueio no X.",
        actionLabel: "Ajustar Horários",
        actionModal: "cadence",
      },
      {
        id: "ultrabrain_filters",
        category: "growth",
        title: "UltraBrain & Filtros do Nicho",
        description: "Define a intensidade estratégica e as palavras-chave/perfis que o robô monitora.",
        status: hasKeywords ? "ok" : "warn",
        statusLabel: `Modo: ${ultraMode.toUpperCase()}`,
        detail: hasKeywords
          ? `Configuração salva (${String(filters.keywords).split(",").length} palavras-chave monitoradas).`
          : "Usando lista padrão do Nicho Hot. Recomendamos revisar seus alvos.",
        actionLabel: "Configurar Estratégia",
        actionTab: "strategy",
      },
      {
        id: "real_actions",
        category: "growth",
        title: "Disparo Real de Comentários & Retweets",
        description: "Envia respostas magnéticas e retweets reais usando OAuth v2 ou Sessão GraphQL com captura de falhas.",
        status: accountsWithAuth.length > 0 && restrictedAccounts.length === 0 ? "ok" : "warn",
        statusLabel:
          restrictedAccounts.length > 0
            ? "Bloqueado pelo Disjuntor"
            : accountsWithAuth.length > 0
              ? "Pronto para Uso"
              : "Requer Token",
        detail:
          restrictedAccounts.length > 0
            ? "Bloqueado automaticamente para proteger a conta restrita até o fim do cooldown."
            : accountsWithAuth.length > 0
              ? "Sistema de comentários magnéticos e retweets reais operacional e gravando no Radar."
              : "Conecte o auth_token ou OAuth 1-Clique na conta para habilitar envios reais.",
        actionLabel: "Testar Comentário",
        actionModal: "comment",
      },
      {
        id: "drive_scheduler",
        category: "content",
        title: "Acervo Drive de Mídia & Agendador",
        description: "Higieniza metadados EXIF, gera legendas e agenda publicações automáticas.",
        status: driveTotal > 0 || (scheduledPostsCount ?? 0) > 0 ? "ok" : "warn",
        statusLabel: drivePostingOn ? "Postagem Ligada" : "Postagem Pausada",
        detail: `${driveTotal} mídia(s) no lote do Drive · ${scheduledPostsCount ?? 0} post(s) agendado(s) na fila.`,
        actionLabel: "Abrir Drive de Mídia",
        actionHref: "/drive",
      },
      {
        id: "env_security",
        category: "security",
        title: "Cofre AES-256 & Variáveis de Ambiente",
        description: "Protege senhas, cookies e autorização OAuth no servidor.",
        status: envOk ? "ok" : "error",
        statusLabel: envOk ? (hasOAuthClient ? "Completo + OAuth" : "Seguro (Sem OAuth ID)") : "Configuração Incompleta",
        detail: envOk
          ? hasOAuthClient
            ? "Chaves de criptografia, sessão admin, Supabase e X_CLIENT_ID configurados."
            : "Criptografia e Supabase configurados. Opcional: defina X_CLIENT_ID para habilitar o botão 'Conectar X 1-Clique'."
          : "Verifique SUPABASE_URL, SUPABASE_SECRET_KEY e ENCRYPTION_MASTER_KEY.",
        actionLabel: "Ver Ajustes",
        actionHref: "/ajustes",
      },
    ];

    const summary = {
      total: items.length,
      ok: items.filter((i) => i.status === "ok").length,
      warn: items.filter((i) => i.status === "warn").length,
      error: items.filter((i) => i.status === "error").length,
    };

    return NextResponse.json({
      ok: true,
      summary,
      items,
      checkedAt: new Date().toISOString(),
    });
  } catch (e) {
    return fail(e);
  }
}
