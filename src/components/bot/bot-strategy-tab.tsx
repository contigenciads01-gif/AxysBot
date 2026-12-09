"use client";

import type { PlatformAccount } from "@/engine/types";
import { ULTRABRAIN_PROFILES, type UltraBrainMode } from "@/engine/ultrabrain/modes";

interface NicheFilters {
  keywords: string;
  targetProfiles: string;
  targetLinks?: string;
  mirrorOwnReposts?: boolean;
  discoveryMode?: "hybrid" | "links" | "mirror" | "niche";
  autoLike: boolean;
  autoBookmark: boolean;
  autoRetweet: boolean;
  autoVisitProfile: boolean;
  autoComment?: boolean;
  commentTemplates?: string;
}

interface Props {
  ultraBrainMode: UltraBrainMode;
  onSelectMode: (mode: UltraBrainMode) => void;
  filters: NicheFilters;
  onOpenFilters: () => void;
  onOpenCadence: () => void;
  activeAccount: PlatformAccount | null;
  onOpenCommentModal: (acc: PlatformAccount) => void;
  onOpenRetweetModal: (acc: PlatformAccount) => void;
}

export function BotStrategyTab({
  ultraBrainMode,
  onSelectMode,
  filters,
  onOpenFilters,
  onOpenCadence,
  activeAccount,
  onOpenCommentModal,
  onOpenRetweetModal,
}: Props) {
  const activeProfile = ULTRABRAIN_PROFILES[ultraBrainMode];

  return (
    <div className="space-y-4 enter">
      {/* 1. Matriz de 4 Modos UltraBrain */}
      <section className="panel panel-pad space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
          <div>
            <h3 className="text-[15.5px] font-[750] text-[var(--ink)] flex items-center gap-2">
              <span>🧠</span> Intensidade & Risco (UltraBrain)
            </h3>
            <p className="text-[12px] text-[var(--muted)] mt-0.5">
              Escolha o equilíbrio entre segurança da conta (anti-ban) e velocidade de atração de novos seguidores.
            </p>
          </div>
          <span className={`tag font-mono text-[11px] font-bold border ${activeProfile.riskBadgeClass}`}>
            Ativo: {activeProfile.name}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(ULTRABRAIN_PROFILES) as UltraBrainMode[]).map((mKey) => {
            const p = ULTRABRAIN_PROFILES[mKey];
            const isSelected = ultraBrainMode === mKey;
            return (
              <button
                key={mKey}
                type="button"
                onClick={() => onSelectMode(mKey)}
                className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? `bg-gradient-to-b ${p.bgGradient} ${p.borderClass} ring-1 ring-purple-500/40 shadow-md`
                    : "bg-[var(--sunken)]/50 border-[var(--line)] hover:bg-[var(--surface)] opacity-85 hover:opacity-100"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13px] font-[750] text-[var(--ink)]">{p.badge}</span>
                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border font-semibold ${p.riskBadgeClass}`}>
                      {p.riskLevel.split(" ")[0]}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[var(--muted)] mt-1.5 leading-snug">{p.tagline}</p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-[var(--line)] space-y-1 text-[11.5px] w-full">
                  <div className="flex items-center justify-between text-[var(--ink-2)]">
                    <span>Ritmo:</span>
                    <span className="font-mono font-semibold text-[var(--ink)]">{p.actionsPerHour}</span>
                  </div>
                  <div className="flex items-center justify-between text-[var(--ink-2)]">
                    <span>Projeção:</span>
                    <span className={`font-mono font-bold ${p.colorClass}`}>{p.dailyFollowerEst}</span>
                  </div>
                  <div className="pt-1 text-[10.5px] font-bold text-center">
                    {isSelected ? (
                      <span className="text-purple-300">● MODO SELECIONADO</span>
                    ) : (
                      <span className="text-[var(--muted)]">Clique para ativar</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--sunken)]/60 text-[12px] text-[var(--ink-2)] leading-relaxed">
          <strong className="text-[var(--ink)]">Como opera neste modo:</strong> {activeProfile.strategyText}
        </div>
      </section>

      {/* 2. Alvos do Nicho & Laboratório de Ações Reais */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card Esquerdo: Alvos e Regras */}
        <section className="panel panel-pad flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h3 className="text-[15px] font-[750] text-[var(--ink)] flex items-center gap-2">
                <span>🎯</span> Alvos de Interação & Nicho
              </h3>
              <button type="button" onClick={onOpenFilters} className="btn btn-sm btn-glass">
                Editar Alvos
              </button>
            </div>

            <div className="space-y-2 text-[12.5px]">
              <div>
                <div className="label">Palavras-chave monitoradas</div>
                <div className="mt-1 p-2.5 rounded-lg bg-[var(--sunken)] border border-[var(--line)] text-[var(--ink-2)] text-[12px]">
                  {filters.keywords || "Nenhuma palavra-chave configurada"}
                </div>
              </div>

              <div>
                <div className="label">Perfis referência / concorrentes</div>
                <div className="mt-1 p-2.5 rounded-lg bg-[var(--sunken)] border border-[var(--line)] text-sky-400 font-mono text-[12px]">
                  {filters.targetProfiles || "Nenhum perfil alvo"}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {filters.autoLike && <span className="tag tag-ok">❤️ Curtidas orgânicas</span>}
                {filters.autoBookmark && <span className="tag tag-blue">🔖 Salvar posts</span>}
                {filters.autoRetweet && <span className="tag tag-warn">🔁 Retweets</span>}
                {filters.autoVisitProfile && <span className="tag">👀 Visitar perfis</span>}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between">
            <span className="text-[11.5px] text-[var(--muted)]">
              Pausas biológicas (sono e almoço) protegem a conta 24h.
            </span>
            <button type="button" onClick={onOpenCadence} className="btn btn-sm btn-glass">
              ⏰ Ajustar Horários
            </button>
          </div>
        </section>

        {/* Card Direito: Disparos Manuais Diretos */}
        <section className="panel panel-pad flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
              <h3 className="text-[15px] font-[750] text-[var(--ink)] flex items-center gap-2">
                <span>⚡</span> Ações Diretas na Conta Ativa
              </h3>
              {activeAccount && (
                <span className="tag tag-blue font-mono text-[11px]">@{activeAccount.username}</span>
              )}
            </div>

            <p className="text-[12.5px] text-[var(--ink-2)] leading-relaxed">
              Use o laboratório abaixo para disparar um comentário magnético ou retweet real imediatamente em qualquer link de post do X (com proteção automática do Disjuntor Anti-Ban).
            </p>
          </div>

          {activeAccount ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onOpenCommentModal(activeAccount)}
                className="btn btn-primary w-full justify-center"
              >
                <span>💬</span> Disparar Comentário Real
              </button>
              <button
                type="button"
                onClick={() => onOpenRetweetModal(activeAccount)}
                className="btn btn-glass w-full justify-center"
              >
                <span>🔁</span> Disparar Retweet Real
              </button>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-[var(--sunken)] text-[12px] text-[var(--muted)]">
              Conecte pelo menos uma conta na aba <strong>Minhas Contas</strong> para disparar ações manuais.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
