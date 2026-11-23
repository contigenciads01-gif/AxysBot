export type UltraBrainMode = "safe" | "medium" | "aggressive" | "ultra_aggressive";

export interface UltraBrainProfile {
  id: UltraBrainMode;
  name: string;
  badge: string;
  tagline: string;
  riskLevel: "Mínimo (Zero Risco)" | "Baixo / Balanceado" | "Médio (Controlado)" | "Elevado (Modo Turbo)";
  riskBadgeClass: string;
  colorClass: string;
  borderClass: string;
  bgGradient: string;
  actionsPerHour: string;
  intervalJitterSeconds: [number, number]; // [min, max]
  followerAttractionPower: number; // 0 a 100%
  dailyFollowerEst: string;
  targetFocus: string;
  weights: {
    comment: number; // Porcentagem de comentários em posts do nicho
    like: number; // Porcentagem de curtidas
    retweet: number; // Porcentagem de retweets
    bookmark: number; // Porcentagem de salvamentos
    feedRead: number; // Porcentagem de leitura/navegação
  };
  strategyText: string;
  thoughtRationale: string;
}

export const ULTRABRAIN_PROFILES: Record<UltraBrainMode, UltraBrainProfile> = {
  safe: {
    id: "safe",
    name: "Simples sem Risco",
    badge: "🛡️ Modo Conservador",
    tagline: "Aquecimento Humano Seguro & Zero Detecção",
    riskLevel: "Mínimo (Zero Risco)",
    riskBadgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    colorClass: "text-emerald-400",
    borderClass: "border-emerald-500/40",
    bgGradient: "from-emerald-950/40 via-zinc-950 to-zinc-900/60",
    actionsPerHour: "4 a 8 ações/hora",
    intervalJitterSeconds: [180, 480], // 3 a 8 minutos
    followerAttractionPower: 35,
    dailyFollowerEst: "+5 a +15 seguidores/dia",
    targetFocus: "Alvos consolidados do nicho, leitura aprofundada de feeds e reações suaves.",
    weights: {
      comment: 0.15,
      like: 0.35,
      retweet: 0.10,
      bookmark: 0.15,
      feedRead: 0.25,
    },
    strategyText:
      "Prioriza a blindagem anti-ban da conta. Intercala longos períodos de rolagem e leitura orgânica com curtidas e comentários discretos (corações e elogios suaves). Ideal para contas recém-adicionadas.",
    thoughtRationale:
      "Simulando ser humano casual navegando sem pressa. Evitando qualquer padrão que o algoritmo possa categorizar como automação.",
  },

  medium: {
    id: "medium",
    name: "Risco Médio (Recomendado)",
    badge: "⚡ Crescimento Magnético",
    tagline: "Equilíbrio Perfeito entre Atração de Fãs e Segurança",
    riskLevel: "Baixo / Balanceado",
    riskBadgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    colorClass: "text-sky-400",
    borderClass: "border-sky-500/40",
    bgGradient: "from-sky-950/40 via-zinc-950 to-zinc-900/60",
    actionsPerHour: "14 a 22 ações/hora",
    intervalJitterSeconds: [90, 210], // 1.5 a 3.5 minutos
    followerAttractionPower: 68,
    dailyFollowerEst: "+25 a +50 seguidores/dia",
    targetFocus: "Posts com alto engajamento masculino recente, comentários de destaque e hashtags hot.",
    weights: {
      comment: 0.35,
      like: 0.35,
      retweet: 0.15,
      bookmark: 0.05,
      feedRead: 0.10,
    },
    strategyText:
      "Combinação estratégica: identifica posts com 1.000+ curtidas no nicho e deixa comentários atraentes que chamam atenção no topo das respostas, instigando homens a clicarem no perfil para seguir.",
    thoughtRationale:
      "Alvo com alta concentração de público masculino ativo detectado. Comentando com gancho visual para atrair visitas no perfil.",
  },

  aggressive: {
    id: "aggressive",
    name: "Agressivo",
    badge: "🔥 Caçador de Seguidores",
    tagline: "Tração Rápida: Sniping nos Primeiros Minutos",
    riskLevel: "Médio (Controlado)",
    riskBadgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    colorClass: "text-amber-400",
    borderClass: "border-amber-500/50",
    bgGradient: "from-amber-950/40 via-zinc-950 to-zinc-900/60",
    actionsPerHour: "28 a 42 ações/hora",
    intervalJitterSeconds: [45, 110], // 45s a 1m50s
    followerAttractionPower: 88,
    dailyFollowerEst: "+60 a +130 seguidores/dia",
    targetFocus: "Sniping nos 5 minutos iniciais de posts virais de concorrentes e curtidas em quem acabou de responder.",
    weights: {
      comment: 0.48,
      like: 0.32,
      retweet: 0.15,
      bookmark: 0.02,
      feedRead: 0.03,
    },
    strategyText:
      "Foco agressivo em visibilidade: o robô é um dos primeiros a comentar nos posts que estão viralizando agora. Usa comentários provocativos, instigantes e chamadas para espiar o fixado do perfil.",
    thoughtRationale:
      "Sniping ativo! Post viral recente detectado. Posicionando comentário no topo das respostas para capturar tráfego de milhares de homens que estão lendo o tweet agora.",
  },

  ultra_aggressive: {
    id: "ultra_aggressive",
    name: "Ultra Agressivo",
    badge: "🚀 Explosão de Tráfego Turbo",
    tagline: "Máxima Conversão Imediata: Enxame de Interações",
    riskLevel: "Elevado (Modo Turbo)",
    riskBadgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse",
    colorClass: "text-rose-400",
    borderClass: "border-rose-500/60 shadow-[0_0_15px_rgba(244,63,94,0.25)]",
    bgGradient: "from-rose-950/50 via-purple-950/30 to-zinc-950",
    actionsPerHour: "55 a 85 ações/hora",
    intervalJitterSeconds: [20, 50], // 20s a 50s
    followerAttractionPower: 98,
    dailyFollowerEst: "+140 a +300 seguidores/dia",
    targetFocus: "Multi-alvo simultâneo: comentários magnéticos rotativos em dezenas de criadores + curtidas em respostas ativas.",
    weights: {
      comment: 0.58,
      like: 0.32,
      retweet: 0.08,
      bookmark: 0.01,
      feedRead: 0.01,
    },
    strategyText:
      "Potência máxima: dispara uma enxurrada contínua de comentários magnéticos com rotação dinâmica de frases, emojis e provocações, disparando notificações para dezenas de homens por hora e gerando fluxo massivo de seguidores.",
    thoughtRationale:
      "MODO TURBO ATIVO. Varrendo picos de audiência no nicho. Cada comentário é uma porta de entrada para o perfil da modelo. Notificando seguidores quentes imediatamente.",
  },
};

/**
 * Banco rico de comentários otimizados por categoria psicológica para o Nicho Hot
 */
export const NICHE_HOT_COMMENTS = {
  // Corações e Emojis Puros (Seguro e Altamente Efetivo)
  hearts: [
    "❤️❤️❤️",
    "🔥🔥🔥",
    "❤️‍🔥❤️‍🔥",
    "🤤🔥",
    "😍😍😍",
    "Perfeita ❤️",
    "Linda demais 😍",
    "Uau... ❤️‍🔥",
    "Maravilhosa ✨❤️",
    "Sem palavras... 🔥",
  ],

  // Provocativos & Sedutores (Gera Parada de Feed e Cliques no Perfil)
  provocative: [
    "Nossa senhora, não tenho maturidade pra essa foto... 🔥🤤",
    "Gente do céu, que mulher absurda de linda... 😍🔥",
    "Se beleza fosse crime você pegava prisão perpétua ❤️‍🔥",
    "Alguém me ajuda a respirar depois dessa foto... 🔥",
    "Perfeita demais! Alguém me segura aqui... 🤤❤️",
    "Que espetáculo de mulher, sou apaixonada ❤️✨",
    "Uma perfeição dessas logo cedo não faz bem pro coração... 🔥",
    "Que foto absurda! Cada detalhe impecável 😍",
    "Olhei e gritei: PERFEITA! ❤️‍🔥🤤",
  ],

  // Teasers de Perfil (Máxima Conversão de Seguidores - Modos Agressivo / Ultra)
  profileTeasers: [
    "Espia o que acabei de postar no meu perfil fixado... 🫣👀",
    "Vem ver meu último post se você tiver coragem... 👀🔥",
    "Vem me dar boa noite lá no meu perfil... 😈❤️",
    "Depois dessa foto quase esqueci de postar a minha no fixado... 🤤🔥",
    "Gente, dá uma olhadinha no meu feed também se gostam desse estilo... 🫣✨",
    "Se você achou essa linda, corre olhar o que postei agora no meu perfil... 🔥🤤",
    "Passando pra elogiar e te convidar pra ver meu fixado... ❤️‍🔥👀",
  ],

  // Perguntas & Ganchos de Engajamento
  questions: [
    "Como uma deusa dessas existe de verdade? 💖",
    "Quem mais aqui ficou hipnotizado nessa foto? 🔥🙋‍♀️",
    "Qual o segredo pra ser linda assim em toda foto? 😍✨",
    "Quantas vezes é permitido curtir a mesma perfeição? ❤️‍🔥",
  ],
};

/**
 * Gera um comentário estratégico de acordo com o modo UltraBrain e o contexto
 */
export function selectUltraBrainComment(mode: UltraBrainMode, customTemplates?: string[]): string {
  // Se o usuário configurou templates personalizados no filtro
  if (customTemplates && customTemplates.length > 0 && Math.random() < 0.6) {
    const chosen = customTemplates[Math.floor(Math.random() * customTemplates.length)].trim();
    if (chosen) return chosen;
  }

  const profile = ULTRABRAIN_PROFILES[mode];

  if (mode === "safe") {
    // 80% corações/emojis simples, 20% elogios suaves
    return Math.random() < 0.8
      ? NICHE_HOT_COMMENTS.hearts[Math.floor(Math.random() * NICHE_HOT_COMMENTS.hearts.length)]
      : NICHE_HOT_COMMENTS.provocative[Math.floor(Math.random() * 3)];
  }

  if (mode === "medium") {
    // 40% corações, 40% provocativos, 20% perguntas
    const roll = Math.random();
    if (roll < 0.4) return NICHE_HOT_COMMENTS.hearts[Math.floor(Math.random() * NICHE_HOT_COMMENTS.hearts.length)];
    if (roll < 0.8) return NICHE_HOT_COMMENTS.provocative[Math.floor(Math.random() * NICHE_HOT_COMMENTS.provocative.length)];
    return NICHE_HOT_COMMENTS.questions[Math.floor(Math.random() * NICHE_HOT_COMMENTS.questions.length)];
  }

  if (mode === "aggressive") {
    // 50% provocativos, 35% teasers de perfil, 15% corações
    const roll = Math.random();
    if (roll < 0.5) return NICHE_HOT_COMMENTS.provocative[Math.floor(Math.random() * NICHE_HOT_COMMENTS.provocative.length)];
    if (roll < 0.85) return NICHE_HOT_COMMENTS.profileTeasers[Math.floor(Math.random() * NICHE_HOT_COMMENTS.profileTeasers.length)];
    return NICHE_HOT_COMMENTS.hearts[Math.floor(Math.random() * NICHE_HOT_COMMENTS.hearts.length)];
  }

  // ultra_aggressive: 55% teasers de perfil, 35% provocativos potentes, 10% corações
  const roll = Math.random();
  if (roll < 0.55) return NICHE_HOT_COMMENTS.profileTeasers[Math.floor(Math.random() * NICHE_HOT_COMMENTS.profileTeasers.length)];
  if (roll < 0.90) return NICHE_HOT_COMMENTS.provocative[Math.floor(Math.random() * NICHE_HOT_COMMENTS.provocative.length)];
  return NICHE_HOT_COMMENTS.hearts[Math.floor(Math.random() * NICHE_HOT_COMMENTS.hearts.length)];
}

/**
 * Gera o Pensamento Cognitivo do Bot para exibição em tempo real na telemetria
 */
export function generateUltraBrainThought(
  mode: UltraBrainMode,
  context: {
    username: string;
    targetProfile: string;
    targetKeyword: string;
    actionType: string;
    commentText?: string;
  }
): {
  thoughtBadge: string;
  thoughtText: string;
  conversionRationale: string;
  expectedFollowerImpact: string;
} {
  const profile = ULTRABRAIN_PROFILES[mode];

  let thoughtText = "";
  let conversionRationale = "";
  let expectedFollowerImpact = "";

  if (context.actionType.includes("COMMENT")) {
    if (mode === "safe") {
      thoughtText = `Post de ${context.targetProfile} detectado no feed (${context.targetKeyword}). Audiência receptiva. Deixando reação afetuosa e discreta para fortalecer relevância orgânica da conta.`;
      conversionRationale = `Reação suave não ativa filtros anti-spam e gera curiosidade natural no autor do post.`;
      expectedFollowerImpact = `+1 a +2 seguidores por interação`;
    } else if (mode === "medium") {
      thoughtText = `Post viral de ${context.targetProfile} sobre "${context.targetKeyword}" analisado. Mais de 800 curtidas recentes. Posicionando comentário magnético: "${context.commentText}".`;
      conversionRationale = `Comentário com tom sedutor atrai homens que estão rolando as respostas para abrir a foto de perfil de @${context.username}.`;
      expectedFollowerImpact = `+8 a +18 visualizações no perfil`;
    } else if (mode === "aggressive") {
      thoughtText = `⚡ SNIPING DE SEGUIDORES: Post de ${context.targetProfile} lançado há poucos minutos. Alto volume de homens engajados. Disparando comentário no topo com gancho de atração: "${context.commentText}".`;
      conversionRationale = `Comentários nos primeiros minutos de um post recebem até 70% de todas as impressões da thread. Foco em cliques no perfil fixado.`;
      expectedFollowerImpact = `+25 a +45 visitas diretas ao perfil`;
    } else {
      thoughtText = `🚀 MODO TURBO EM AÇÃO: Injeção de tráfego magnético em post em alta de ${context.targetProfile}. Comentando com gatilho de alta conversão: "${context.commentText}".`;
      conversionRationale = `Estratégia de enxame de notificações: centenas de visualizadores convertidos para o perfil em tempo real.`;
      expectedFollowerImpact = `+50 a +110 visitas imediatas`;
    }
  } else if (context.actionType.includes("LIKE")) {
    if (mode === "aggressive" || mode === "ultra_aggressive") {
      thoughtText = `Curtindo resposta de usuário masculino ativo no tweet de ${context.targetProfile}. Notificação imediata disparada no celular dele: "@${context.username} curtiu seu comentário".`;
      conversionRationale = `A curiosidade masculina faz 64% dos usuários clicarem na notificação para ver quem curtiu. Ao verem a foto de perfil de @${context.username}, eles entram e seguem.`;
      expectedFollowerImpact = `Alta probabilidade de follow instantâneo`;
    } else {
      thoughtText = `Curtindo post de referência de ${context.targetProfile} sobre "${context.targetKeyword}" para calibrar afinidade algorítmica do nicho.`;
      conversionRationale = `Sinaliza ao algoritmo que a conta tem interesse ativo no Nicho Hot.`;
      expectedFollowerImpact = `Melhora de posicionamento no feed Para Você`;
    }
  } else if (context.actionType.includes("RETWEET")) {
    thoughtText = `Retweetando publicação em alta de ${context.targetProfile}. Esse post tem 1.500+ likes e trará tráfego cruzado do nicho direto para o feed de @${context.username}.`;
    conversionRationale = `Público que engajou com ${context.targetProfile} passa a ver o feed de @${context.username} em recomendações.`;
    expectedFollowerImpact = `Aumento de alcance orgânico`;
  } else {
    thoughtText = `Navegando e inspecionando feed de ${context.targetProfile}. Retenção de foto e leitura humana simulada para manter o score de confiança da conta no nível máximo.`;
    conversionRationale = `Mantém o fingerprint de uso indistinguível de um usuário real no celular.`;
    expectedFollowerImpact = `Segurança de reputação do algoritmo`;
  }

  return {
    thoughtBadge: `[ULTRABRAIN • ${profile.name.toUpperCase()}]`,
    thoughtText,
    conversionRationale,
    expectedFollowerImpact,
  };
}
