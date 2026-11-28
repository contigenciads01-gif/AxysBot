import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { db } from "@/lib/supabase";
import { probeAccountRestriction } from "@/engine/security/circuit-breaker";
import type { PlatformAccount } from "@/engine/types";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const { id } = await context.params;

    const { data: account, error } = await db()
      .from("platform_accounts")
      .select("id, username, status, auth_token, ct0, access_token, error_message, last_error_at, paused")
      .eq("id", id)
      .single();

    if (error || !account) {
      return NextResponse.json({ error: "Conta não encontrada." }, { status: 404 });
    }

    const diagnosis = await probeAccountRestriction(account as PlatformAccount);

    return NextResponse.json({
      ok: true,
      account: {
        id: account.id,
        username: account.username,
        status: account.status,
        paused: account.paused,
        errorMessage: account.error_message,
        lastErrorAt: account.last_error_at,
      },
      diagnosis,
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const body = (await req.json().catch(() => ({}))) as { action?: "reset" | "probe" };

    if (body.action === "reset") {
      await db()
        .from("platform_accounts")
        .update({
          status: "live",
          paused: false,
          error_message: null,
          last_error_at: null,
          current_action: "Disjuntor desativado pelo operador. Conta reabilitada em Modo Humano.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);

      return NextResponse.json({
        ok: true,
        message: "Disjuntor desativado com sucesso. A conta voltou ao status ativo com proteção de sessões.",
      });
    }

    // Default: probe
    const { data: account } = await db()
      .from("platform_accounts")
      .select("id, username, status, auth_token, ct0, access_token, error_message, last_error_at, paused")
      .eq("id", id)
      .single();

    if (!account) return NextResponse.json({ error: "Conta não encontrada." }, { status: 404 });

    const diagnosis = await probeAccountRestriction(account as PlatformAccount);
    return NextResponse.json({ ok: true, diagnosis });
  } catch (e) {
    return fail(e);
  }
}
