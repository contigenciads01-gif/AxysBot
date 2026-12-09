import "server-only";

export type HumanActivityState =
  | "POCKET_IDLE" // Celular guardado no bolso (pausa de 1.5h a 4h)
  | "SESSION_ACTIVE" // Mexendo no celular agora (sessão de 6 a 18 min)
  | "NIGHT_SLEEP" // Descanso noturno biológico (23:45 às 07:30)
  | "LUNCH_PAUSE" // Pausa de almoço (12:15 às 13:40)
  | "RESTRICTED_COOLDOWN"; // Disjuntor acionado: repouso protetor do X

export interface HumanSessionState {
  state: HumanActivityState;
  stateLabel: string;
  stateDescription: string;
  allowsAction: boolean;
  canWriteAction: boolean;

  // Detalhes da Sessão Atual (quando em SESSION_ACTIVE)
  session?: {
    startedAt: string;
    targetDurationMinutes: number;
    elapsedMinutes: number;
    remainingMinutes: number;
    postsViewed: number;
    scrollsDone: number;
    likesDone: number;
    commentsDone: number;
    maxLikesForThisSession: number;
    maxCommentsForThisSession: number;
  };

  // Detalhes do Celular no Bolso (quando em POCKET_IDLE)
  pocket?: {
    pocketedAt: string;
    cooldownDurationMinutes: number;
    elapsedMinutes: number;
    remainingMinutes: number;
    nextSessionEstimatedAt: string;
  };

  // Cooldown de Restrição (quando em RESTRICTED_COOLDOWN)
  restricted?: {
    reason: string;
    cooldownHoursRemaining: number;
    resumeAt: string;
  };

  // Próxima ação recomendada pela esteira humana
  nextMicroAction: {
    type: "SCROLL_FEED" | "VIEW_MEDIA_PAUSE" | "READ_REPLIES" | "ORGANIC_LIKE" | "ORGANIC_COMMENT" | "WAIT_POCKET";
    label: string;
    detail: string;
    pauseSeconds: number;
  };
}

// Estado em memória por conta
interface AccountMemorySession {
  state: HumanActivityState;
  sessionStartedAt?: number;
  sessionTargetDurationMinutes?: number;
  postsViewed: number;
  scrollsDone: number;
  likesDone: number;
  commentsDone: number;
  maxLikesForThisSession: number;
  maxCommentsForThisSession: number;

  pocketStartedAt?: number;
  pocketDurationMinutes?: number;

  restrictedUntil?: number;
  restrictionReason?: string;
}

const memoryStore = new Map<string, AccountMemorySession>();

function getOrCreateMemory(accountId: string): AccountMemorySession {
  let mem = memoryStore.get(accountId);
  if (!mem) {
    // Inicializa por padrão em POCKET_IDLE com 30 a 70 min restantes
    const initialPocketDuration = Math.floor(Math.random() * 40) + 30;
    mem = {
      state: "POCKET_IDLE",
      pocketStartedAt: Date.now() - Math.floor(Math.random() * 15 * 60 * 1000),
      pocketDurationMinutes: initialPocketDuration,
      postsViewed: 0,
      scrollsDone: 0,
      likesDone: 0,
      commentsDone: 0,
      maxLikesForThisSession: 2,
      maxCommentsForThisSession: 0,
    };
    memoryStore.set(accountId, mem);
  }
  return mem;
}

/**
 * Motor de Sessões Humanas Reais do Celular
 */
export class HumanFlowEngine {
  static hydrateAccountSession(accountId: string, snapshot?: Partial<AccountMemorySession>) {
    if (!snapshot || typeof snapshot !== "object") return;
    const current = getOrCreateMemory(accountId);
    memoryStore.set(accountId, { ...current, ...snapshot });
  }

  static exportAccountSession(accountId: string): AccountMemorySession {
    return { ...getOrCreateMemory(accountId) };
  }

  /**
   * Calcula o estado humano atual de uma conta
   */
  static getCurrentState(accountId: string, isRestricted = false, restrictionMessage = ""): HumanSessionState {
    const mem = getOrCreateMemory(accountId);
    const now = Date.now();

    // 1. Se a conta está sob restrição ativa do X, força RESTRICTED_COOLDOWN
    if (isRestricted) {
      mem.state = "RESTRICTED_COOLDOWN";
      return {
        state: "RESTRICTED_COOLDOWN",
        stateLabel: "🚨 Repouso Protetor do X (Disjuntor)",
        stateDescription: restrictionMessage || "Ações bloqueadas pelo X. Aguardando expiração segura da restrição.",
        allowsAction: false,
        canWriteAction: false,
        restricted: {
          reason: restrictionMessage || "Restrição do X detectada",
          cooldownHoursRemaining: 24,
          resumeAt: new Date(now + 24 * 3600 * 1000).toISOString(),
        },
        nextMicroAction: {
          type: "WAIT_POCKET",
          label: "Conta Congelada",
          detail: "Repouso obrigatório para proteção contra suspensão",
          pauseSeconds: 3600,
        },
      };
    }

    // 2. Checa Horário Biológico Circadiano (São Paulo GMT-3)
    const spTimeStr = new Date().toLocaleTimeString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const [currH, currM] = spTimeStr.split(":").map((v) => parseInt(v, 10) || 0);
    const currMinutes = currH * 60 + currM;

    // Sono Noturno: 23:45 (1425 min) às 07:15 (435 min)
    if (currMinutes >= 1425 || currMinutes < 435) {
      mem.state = "NIGHT_SLEEP";
      return {
        state: "NIGHT_SLEEP",
        stateLabel: "🌙 Sono Noturno (Celular Carregando)",
        stateDescription: "Usuário dormindo naturalmente. Nenhuma atividade até às 07:15.",
        allowsAction: false,
        canWriteAction: false,
        nextMicroAction: {
          type: "WAIT_POCKET",
          label: "Repouso Noturno",
          detail: "Retomada matinal às 07:15",
          pauseSeconds: 1800,
        },
      };
    }

    // Almoço: 12:15 (735 min) às 13:30 (810 min)
    if (currMinutes >= 735 && currMinutes < 810) {
      mem.state = "LUNCH_PAUSE";
      return {
        state: "LUNCH_PAUSE",
        stateLabel: "🍽️ Pausa de Almoço",
        stateDescription: "Pausa para refeição. Nenhuma atividade até às 13:30.",
        allowsAction: false,
        canWriteAction: false,
        nextMicroAction: {
          type: "WAIT_POCKET",
          label: "Intervalo de Refeição",
          detail: "Retomada pós-almoço às 13:30",
          pauseSeconds: 600,
        },
      };
    }

    // 3. Gestão da Sessão Ativa vs Celular no Bolso
    if (mem.state === "SESSION_ACTIVE") {
      const elapsedMs = now - (mem.sessionStartedAt || now);
      const elapsedMin = +(elapsedMs / (1000 * 60)).toFixed(1);
      const targetMin = mem.sessionTargetDurationMinutes || 12;

      // Se a sessão expirou o tempo natural (ex: 8 a 15 min): GUARDA O CELULAR NO BOLSO!
      if (elapsedMin >= targetMin) {
        mem.state = "POCKET_IDLE";
        mem.pocketStartedAt = now;
        // Intervalo aleatório no bolso: entre 90 min e 210 min (1.5h a 3.5h)
        mem.pocketDurationMinutes = Math.floor(Math.random() * 120) + 90;
        mem.postsViewed = 0;
        mem.scrollsDone = 0;
        mem.likesDone = 0;
        mem.commentsDone = 0;
      }
    }

    // Se estiver em POCKET_IDLE
    if (mem.state === "POCKET_IDLE" || mem.state === "NIGHT_SLEEP" || mem.state === "LUNCH_PAUSE") {
      // Se saiu de sono ou almoço, inicializa pocket
      if (!mem.pocketStartedAt) {
        mem.pocketStartedAt = now;
        mem.pocketDurationMinutes = Math.floor(Math.random() * 120) + 90;
      }

      const pocketElapsedMs = now - (mem.pocketStartedAt || now);
      const pocketElapsedMin = +(pocketElapsedMs / (1000 * 60)).toFixed(1);
      const pocketDuration = mem.pocketDurationMinutes || 120;
      const remainingMin = Math.max(0, +(pocketDuration - pocketElapsedMin).toFixed(1));

      // Se passou o tempo no bolso: PEGA O CELULAR E ABRE O TWITTER!
      if (remainingMin <= 0) {
        mem.state = "SESSION_ACTIVE";
        mem.sessionStartedAt = now;
        // Sessão de 7 a 16 minutos
        mem.sessionTargetDurationMinutes = Math.floor(Math.random() * 10) + 7;
        mem.postsViewed = 0;
        mem.scrollsDone = 0;
        mem.likesDone = 0;
        mem.commentsDone = 0;
        // No máximo 1 ou 2 curtidas por sessão, e 0 ou 1 comentário raro
        mem.maxLikesForThisSession = Math.random() < 0.65 ? 1 : 2;
        mem.maxCommentsForThisSession = Math.random() < 0.2 ? 1 : 0;
      } else {
        const nextDate = new Date(now + remainingMin * 60 * 1000);
        const nextTimeStr = nextDate.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

        return {
          state: "POCKET_IDLE",
          stateLabel: "📵 Celular Guardado no Bolso",
          stateDescription: `Pausa humana natural. Próxima checada espontânea do feed por volta das ${nextTimeStr} (${remainingMin} min restantes).`,
          allowsAction: false,
          canWriteAction: false,
          pocket: {
            pocketedAt: new Date(mem.pocketStartedAt || now).toISOString(),
            cooldownDurationMinutes: pocketDuration,
            elapsedMinutes: pocketElapsedMin,
            remainingMinutes: remainingMin,
            nextSessionEstimatedAt: nextDate.toISOString(),
          },
          nextMicroAction: {
            type: "WAIT_POCKET",
            label: "Celular Guardado",
            detail: `Aguardando intervalo natural (${remainingMin}m restantes)`,
            pauseSeconds: 60,
          },
        };
      }
    }

    // 4. Se chegou aqui, está em SESSION_ACTIVE (Mexendo no Celular)
    const elapsedMs = now - (mem.sessionStartedAt || now);
    const elapsedMin = +(elapsedMs / (1000 * 60)).toFixed(1);
    const targetMin = mem.sessionTargetDurationMinutes || 12;
    const remainingMin = Math.max(0, +(targetMin - elapsedMin).toFixed(1));

    // Determina a micro-ação humana (90% Leitura / 10% Escrita)
    const roll = Math.random();
    let nextMicro: HumanSessionState["nextMicroAction"];

    // Apenas pode curtir se ainda não atingiu o teto da sessão e o roll permitir
    const canLike = mem.likesDone < mem.maxLikesForThisSession;
    const canComment = mem.commentsDone < mem.maxCommentsForThisSession;

    if (roll < 0.58) {
      // 58%: Scroll com inércia natural
      const px = Math.floor(Math.random() * 450) + 220;
      const pauseSec = +(Math.random() * 5 + 3).toFixed(1);
      nextMicro = {
        type: "SCROLL_FEED",
        label: `Rolando Feed (${px}px)`,
        detail: `Rolando a timeline com inércia natural de dedo no celular`,
        pauseSeconds: pauseSec,
      };
    } else if (roll < 0.82) {
      // 24%: Olhando foto / vídeo
      const pauseSec = +(Math.random() * 12 + 6).toFixed(1);
      nextMicro = {
        type: "VIEW_MEDIA_PAUSE",
        label: `Parando para Olhar Publicação`,
        detail: `Parou para visualizar foto/vídeo no feed por ${pauseSec}s`,
        pauseSeconds: pauseSec,
      };
    } else if (roll < 0.92) {
      // 10%: Lendo comentários sem responder
      const pauseSec = +(Math.random() * 14 + 8).toFixed(1);
      nextMicro = {
        type: "READ_REPLIES",
        label: `Lendo Comentários de um Post`,
        detail: `Abrindo respostas para ler a discussão como lurker`,
        pauseSeconds: pauseSec,
      };
    } else if (canLike && roll < 0.98) {
      // 6%: Curtida Orgânica Selecionada
      nextMicro = {
        type: "ORGANIC_LIKE",
        label: `Curtida Orgânica`,
        detail: `Curtiu uma foto que realmente chamou atenção no nicho`,
        pauseSeconds: 4.5,
      };
    } else if (canComment) {
      // 2%: Comentário Raro e Cuidadoso
      nextMicro = {
        type: "ORGANIC_COMMENT",
        label: `Comentário Magnético Raro`,
        detail: `Deixando 1 comentário sedutor em post relevante`,
        pauseSeconds: 8.0,
      };
    } else {
      // Fallback para scroll suave
      nextMicro = {
        type: "SCROLL_FEED",
        label: `Navegação Suave`,
        detail: `Observando posts sem interagir`,
        pauseSeconds: 4.0,
      };
    }

    return {
      state: "SESSION_ACTIVE",
      stateLabel: "📱 Mexendo no Celular (Sessão Ativa)",
      stateDescription: `Navegando há ${elapsedMin} min (${remainingMin} min restantes). Foco em leitura e rolagem para blindagem da conta.`,
      allowsAction: true,
      canWriteAction: nextMicro.type === "ORGANIC_LIKE" || nextMicro.type === "ORGANIC_COMMENT",
      session: {
        startedAt: new Date(mem.sessionStartedAt || now).toISOString(),
        targetDurationMinutes: targetMin,
        elapsedMinutes: elapsedMin,
        remainingMinutes: remainingMin,
        postsViewed: mem.postsViewed,
        scrollsDone: mem.scrollsDone,
        likesDone: mem.likesDone,
        commentsDone: mem.commentsDone,
        maxLikesForThisSession: mem.maxLikesForThisSession,
        maxCommentsForThisSession: mem.maxCommentsForThisSession,
      },
      nextMicroAction: nextMicro,
    };
  }

  /**
   * Registra a execução de uma micro-ação na sessão atual
   */
  static recordActionStep(accountId: string, actionType: string) {
    const mem = getOrCreateMemory(accountId);
    if (actionType.includes("SCROLL")) {
      mem.scrollsDone++;
      mem.postsViewed += Math.floor(Math.random() * 3) + 1;
    } else if (actionType.includes("PAUSE") || actionType.includes("READ")) {
      mem.postsViewed++;
    } else if (actionType.includes("LIKE")) {
      mem.likesDone++;
    } else if (actionType.includes("COMMENT")) {
      mem.commentsDone++;
    }
  }

  /**
   * Força início de uma sessão manual pelo usuário (ex: botão "Pegar Celular Agora")
   */
  static startManualSession(accountId: string, durationMinutes = 10) {
    const mem = getOrCreateMemory(accountId);
    mem.state = "SESSION_ACTIVE";
    mem.sessionStartedAt = Date.now();
    mem.sessionTargetDurationMinutes = durationMinutes;
    mem.postsViewed = 0;
    mem.scrollsDone = 0;
    mem.likesDone = 0;
    mem.commentsDone = 0;
    mem.maxLikesForThisSession = 2;
    mem.maxCommentsForThisSession = 1;
  }

  /**
   * Força guardar o celular no bolso (ex: botão "Guardar no Bolso")
   */
  static forcePocketIdle(accountId: string, pocketMinutes = 120) {
    const mem = getOrCreateMemory(accountId);
    mem.state = "POCKET_IDLE";
    mem.pocketStartedAt = Date.now();
    mem.pocketDurationMinutes = pocketMinutes;
  }
}
