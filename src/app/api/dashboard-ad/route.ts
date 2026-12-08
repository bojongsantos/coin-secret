import { getCurrentUser, requireAdmin } from "@/infrastructure/auth/current-user";
import { adMutation, readDashboardAd, saveDashboardAd } from "@/infrastructure/admin/dashboard-ad";
import { adminMutationLimiter } from "@/infrastructure/admin/rate-limit";
import { readAdminMutation } from "@/shared/server/admin-request";
import { apiError, tooManyRequests } from "@/shared/server/http";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  try {
    const user = await getCurrentUser();
    return Response.json({ ad: !user || user.plan === "FREE" ? await readDashboardAd() : null }, { headers });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const admin = await requireAdmin();
    const decision = adminMutationLimiter.check(admin.id);
    if (!decision.allowed) return tooManyRequests(decision.retryAfterSeconds);
    const input = await readAdminMutation(request, adMutation, 13 * 1024 * 1024);
    return Response.json({ ad: await saveDashboardAd(admin.id, input) }, { headers });
  } catch (error) {
    return apiError(error);
  }
}
