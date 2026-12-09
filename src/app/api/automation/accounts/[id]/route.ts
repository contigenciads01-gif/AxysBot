import { NextResponse } from "next/server";
import { requireSession, fail } from "@/lib/http";
import { AutomationService } from "@/engine/services/automation-service";

const ACCOUNT_PROFILE_KEYS = new Set([
  "platform",
  "display_name",
  "email",
  "account_password",
  "email_password",
  "phone",
  "auth_token",
  "ct0",
  "proxy",
  "proxy_active",
  "paused",
  "is_active",
  "status",
  "current_action",
]);

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as {
      paused?: boolean;
      account?: Record<string, unknown>;
      config?: Record<string, unknown>;
    };

    if (body.paused !== undefined) {
      await AutomationService.toggleAccountPause(id, body.paused);
    }

    const mergedConfig = { ...(body.account ?? {}), ...(body.config ?? {}) };
    const profilePatch: Record<string, unknown> = {};
    const botConfigPatch: Record<string, unknown> = {};

    for (const [k, v] of Object.entries(mergedConfig)) {
      if (ACCOUNT_PROFILE_KEYS.has(k)) {
        profilePatch[k] = v;
      } else {
        botConfigPatch[k] = v;
      }
    }

    if (Object.keys(profilePatch).length > 0) {
      await AutomationService.updateAccountProfile(id, profilePatch);
    }

    if (Object.keys(botConfigPatch).length > 0) {
      await AutomationService.updateAccountConfig(id, botConfigPatch);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession();
  if (denied) return denied;

  try {
    const { id } = await params;
    await AutomationService.deleteAccount(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
