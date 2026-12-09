"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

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

interface ChecklistPayload {
  ok: boolean;
  summary: { total: number; ok: number; warn: number; error: number };
  items: ChecklistItem[];
  checkedAt: string;
}

interface Props {
  onNavigateTab: (tab: "accounts" | "radar" | "strategy" | "checklist") => void;
  onOpenModal: (modal: "filters" | "cadence" | "comment" | "manual" | "settings") => void;
}

const CATEGORY_LABELS: Record<ChecklistItem["category"], string> = {
  core: "Núcleo & Contas",
  security: "Blindagem Anti-Ban",
  growth: "Crescimento & IA",
  content: "Conteúdo & Agenda",
};

export function BotChecklistTab({ onNavigateTab, onOpenModal }: Props) {
  const [data, setData] = useState<ChecklistPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runCheck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/automation/checklist", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Falha ao executar checklist.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao verificar sistema.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    runCheck();
  }, [runCheck]);

  if (loading && !data) {
    return (
      <div className="panel panel-pad space-y-3">
        <div className="h-6 w-64 skeleton" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 skeleton rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel panel-pad border-rose-500/40 bg-rose-950/15 space-y-3">
        <div className="font-[700] text-rose-300">Erro ao rodar diagnóstico completo</div>
        <p className="text-[12.5px] text-[var(--ink-2)]">{error}</p>
        <button type="button" onClick={runCheck} className="btn btn-sm btn-primary">
          Tentar Novamente
        </button>
      </div>
    );
  }

  const summary = data?.summary ?? { total: 0, ok: 0, warn: 0, error: 0 };
  const pct = summary.total > 0 ? Math.round((summary.ok / summary.total) * 100) : 0;

  return (
    <div className="space-y-4 enter">
      {/* Cabeçalho de Saúde Geral */}
      <div className="panel panel-pad flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-[16px] font-[750] text-[var(--ink)]">
              Checklist Completo do Bot ({summary.ok}/{summary.total} prontos)
            </h3>
            <span
              className={`tag font-mono text-[11px] font-bold ${
                summary.error > 0 ? "tag-bad" : summary.warn > 0 ? "tag-warn" : "tag-ok"
              }`}
            >
              {pct}% OPERACIONAL
            </span>
          </div>
          <p className="text-[12.5px] text-[var(--ink-2)]">
            Verificação real em tempo real de banco de dados, sessões humanas, disjuntor anti-ban, disparos e agenda.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-3 text-[12px] font-mono">
            <span className="text-emerald-400 font-bold">✅ {summary.ok} OK</span>
            <span className="text-amber-400 font-bold">⚠️ {summary.warn} Atenção</span>
            {summary.error > 0 && <span className="text-rose-400 font-bold">❌ {summary.error} Crítico</span>}
          </div>
          <button
            type="button"
            onClick={runCheck}
            disabled={loading}
            className="btn btn-sm btn-primary"
          >
            {loading ? "Verificando..." : "🔄 Revalidar Tudo"}
          </button>
        </div>
      </div>

      {/* Barra de Progresso */}
      <div className="w-full h-2 rounded-full bg-[var(--sunken)] border border-[var(--line)] overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${
            summary.error > 0
              ? "bg-gradient-to-r from-rose-500 to-amber-500"
              : summary.warn > 0
                ? "bg-gradient-to-r from-emerald-500 to-sky-400"
                : "bg-emerald-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Grid de Itens do Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {(data?.items ?? []).map((item) => {
          const borderStyle =
            item.status === "ok"
              ? "border-emerald-500/25 bg-[var(--surface)]"
              : item.status === "warn"
                ? "border-amber-500/35 bg-amber-950/10"
                : "border-rose-500/50 bg-rose-950/15";

          const icon = item.status === "ok" ? "✅" : item.status === "warn" ? "⚠️" : "❌";
          const tagCls = item.status === "ok" ? "tag-ok" : item.status === "warn" ? "tag-warn" : "tag-bad";

          return (
            <div
              key={item.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${borderStyle}`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[16px] shrink-0">{icon}</span>
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--muted)]">
                        {CATEGORY_LABELS[item.category]}
                      </div>
                      <h4 className="text-[13.5px] font-[720] text-[var(--ink)] leading-snug">
                        {item.title}
                      </h4>
                    </div>
                  </div>
                  <span className={`tag text-[10.5px] font-mono shrink-0 ${tagCls}`}>
                    {item.statusLabel}
                  </span>
                </div>

                <p className="text-[11.5px] text-[var(--muted)] leading-relaxed">
                  {item.description}
                </p>

                <div className="p-2.5 rounded-lg bg-[var(--sunken)]/70 border border-[var(--line)] text-[11.5px] text-[var(--ink-2)] leading-relaxed">
                  {item.detail}
                </div>
              </div>

              {(item.actionHref || item.actionModal || item.actionTab) && item.actionLabel && (
                <div className="pt-1 flex justify-end">
                  {item.actionHref ? (
                    <Link href={item.actionHref} className="btn btn-sm btn-glass text-[12px]">
                      {item.actionLabel} →
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-glass text-[12px]"
                      onClick={() => {
                        if (item.actionModal) onOpenModal(item.actionModal);
                        else if (item.actionTab) onNavigateTab(item.actionTab);
                      }}
                    >
                      {item.actionLabel} →
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
