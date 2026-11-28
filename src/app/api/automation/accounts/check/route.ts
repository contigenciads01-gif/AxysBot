import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { probeAccountRestriction } from "@/engine/security/circuit-breaker";
import type { PlatformAccount } from "@/engine/types";

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      accountIds?: string[];
      forceClearCooldown?: boolean;
    };

    let query = db()
      .from("platform_accounts")
      .select("id, username, status, auth_token, ct0, access_token, error_message, last_error_at, paused");

    if (body.accountIds && body.accountIds.length > 0) {
      query = query.in("id", body.accountIds);
    }

    const { data: accounts, error } = await query;
    if (error) throw error;

    const results: Array<{
      id: string;
      username: string;
      status: string;
      isRestricted: boolean;
      headline: string;
      detail: string;
      cooldownHoursRemaining: number;
      recommendations: string[];
    }> = [];

    for (const acc of (accounts ?? []) as PlatformAccount[]) {
      // Se o usuário solicitou limpeza manual de cooldown forçada
      if (body.forceClearCooldown) {
        await db()
          .from("platform_accounts")
          .update({
            status: "live",
            paused: false,
            error_message: null,
            last_error_at: null,
            current_action: "Cooldown resetado manualmente pelo operador. Conta reabilitada.",
            updated_at: new Date().toISOString(),
          })
          .eq("id", acc.id);

        results.push({
          id: acc.id,
          username: acc.username,
          status: "live",
          isRestricted: false,
          headline: "Cooldown Resetado",
          detail: "A conta foi desbloqueada manualmente e retornou para o modo humano.",
          cooldownHoursRemaining: 0,
          recommendations: ["Opere com cuidado e com sessões de 10 min."],
        });
        continue;
      }

      // Executa o Raio-X Diagnóstico Profundo
      const diagnosis = await probeAccountRestriction(acc);

      if (diagnosis.isRestricted) {
        results.push({
          id: acc.id,
          username: acc.username,
          status: acc.status === "die" ? "die" : "restricted",
          isRestricted: true,
          headline: diagnosis.headline,
          detail: diagnosis.detail,
          cooldownHoursRemaining: diagnosis.cooldownHours,
          recommendations: diagnosis.recommendations,
        });
      } else {
        // Se estava restrita e o diagnóstico comprovou que está limpa, descongela
        if (acc.status === "restricted" || acc.status === "rate_limited") {
          await db()
            .from("platform_accounts")
            .update({
              status: "live",
              paused: false,
              error_message: null,
              last_error_at: null,
              current_action: "Restrição expirou. Conta 100% liberada e saudável no X.",
              updated_at: new Date().toISOString(),
            })
            .eq("id", acc.id);
        }

        results.push({
          id: acc.id,
          username: acc.username,
          status: "live",
          isRestricted: false,
          headline: diagnosis.headline,
          detail: diagnosis.detail,
          cooldownHoursRemaining: 0,
          recommendations: diagnosis.recommendations,
        });
      }
    }

    return NextResponse.json({ ok: true, results });
  } catch (e) {
    return fail(e);
  }
}
