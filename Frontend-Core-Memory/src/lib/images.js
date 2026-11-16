// Photos straight from a phone are far larger than this app needs (and than PHP's default
// upload limit allows), so they are scaled down in the browser before being sent.

const MAX_EDGE = 1800;
const QUALITY = 0.85;

/** Returns { blob, name } ready for upload. Small files and GIFs pass through untouched. */
export async function prepareImage(file) {
  if (file.type === "image/gif" || !file.type.startsWith("image/")) {
    return { blob: file, name: file.name };
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { blob: file, name: file.name };
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 900_000 && ["image/jpeg", "image/webp", "image/png"].includes(file.type)) {
    bitmap.close();
    return { blob: file, name: file.name };
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
  if (!blob) return { blob: file, name: file.name };
  return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg" };
}
