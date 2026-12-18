import "server-only";
import sharp from "sharp";
import { readNewsImageBody } from "@/infrastructure/news/image-processing";
import { isAvatarPreset } from "@/core/domain/identity/avatar";
import { HttpError, readBoundedJson } from "@/shared/server/http";

const formats = new Map([["image/jpeg", "jpeg"], ["image/png", "png"], ["image/webp", "webp"]]);

export async function readAvatar(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (type === "application/json") {
    const body = await readBoundedJson(request, 256);
    if (body && typeof body === "object" && "preset" in body &&
        (body.preset === null || isAvatarPreset(body.preset))) return body.preset;
    throw new HttpError(400, "Invalid avatar.", "INVALID_AVATAR");
  }
  const expected = formats.get(type);
  if (!expected) throw new HttpError(415, "Unsupported image.", "INVALID_AVATAR");
  const bytes = await readNewsImageBody(request);
  try {
    const image = sharp(bytes, { limitInputPixels: 20_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if (meta.format !== expected || (meta.pages ?? 1) !== 1) throw new Error("Invalid format");
    const pixels = await image.rotate().resize(192, 192, { fit: "cover" })
      .flatten({ background: "#101527" }).webp({ quality: 85 }).toBuffer();
    if (pixels.length > 65536) throw new Error("Too large");
    return "data:image/webp;base64," + pixels.toString("base64");
  } catch {
    throw new HttpError(422, "Invalid profile image.", "INVALID_AVATAR");
  }
}
