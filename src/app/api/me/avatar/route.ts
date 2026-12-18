import { createFixedWindowLimiter } from "@/core/application/rate-limit/fixed-window";
import { requireUser } from "@/infrastructure/auth/current-user";
import { readAvatar } from "@/infrastructure/auth/avatar";
import { prisma } from "@/infrastructure/database/prisma";
import { assertAdminOrigin } from "@/shared/server/admin-request";
import { apiError, tooManyRequests } from "@/shared/server/http";

const limiter = createFixedWindowLimiter({ limit: 10, windowMs: 60_000 });

export async function POST(request: Request) {
  try {
    assertAdminOrigin(request);
    const user = await requireUser();
    const decision = limiter.check(user.id);
    if (!decision.allowed) return tooManyRequests(decision.retryAfterSeconds);
    const image = await readAvatar(request);
    await prisma.user.update({ where: { id: user.id }, data: { image }, select: { id: true } });
    return Response.json({ image }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
