import "server-only";
import { z } from "zod";
import { prisma } from "@/infrastructure/database/prisma";
import { optimizeNewsImage } from "@/infrastructure/news/image-processing";
import { HttpError } from "@/shared/server/http";

const key = "dashboard.sponsored-banner.v1";
const httpsUrl = z.url({ protocol: /^https$/ }).max(2048);
const bundledImage = "/ads/bitunix-academy.jpg";
const fields = z.object({
  alt: z.string().trim().min(1).max(200),
  href: httpsUrl,
  image: z.union([httpsUrl, z.literal(bundledImage), z.string().max(1_400_000).regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/)]),
});
export const adMutation = z.union([
  z.object({ ad: fields, upload: z.string().max(11_200_000).optional() }),
  z.object({ ad: z.null() }),
]);

export async function readDashboardAd() {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  if (!row) return { image: bundledImage, href: "https://www.bitunix.com/register?vipCode=coinsecret", alt: "Bitunix Academy — Better Liquidity, Better Trading" };
  const result = z.object({ ad: fields.nullable() }).safeParse(row.value);
  return result.success ? result.data.ad : null;
}

export async function saveDashboardAd(actorId: string, input: z.infer<typeof adMutation>) {
  let ad = input.ad;
  if (ad && "upload" in input && input.upload) {
    const match = /^data:(image\/(?:jpeg|png|webp|avif));base64,([A-Za-z0-9+/]+=*)$/.exec(input.upload);
    if (!match) throw new HttpError(400, "Choose a JPEG, PNG, WebP, or AVIF image.", "INVALID_IMAGE");
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > 8 * 1024 * 1024) throw new HttpError(413, "Choose an image under 8 MB.", "IMAGE_TOO_LARGE");
    const image = await optimizeNewsImage(bytes, match[1]);
    ad = { ...ad, image: `data:image/webp;base64,${Buffer.from(image.data).toString("base64")}` };
  }
  const value = { ad };
  await prisma.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: actorId }, select: { role: true, emailVerified: true } });
    if (actor?.role !== "ADMIN" || !actor.emailVerified) throw new HttpError(403, "Admin access required.", "FORBIDDEN");
    await tx.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
    await tx.auditLog.create({ data: { actorId, action: ad ? "admin.ad.save" : "admin.ad.delete", entityType: "AppSetting", entityId: key } });
  });
  return ad;
}
