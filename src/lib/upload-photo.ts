import { createClient } from "@/lib/supabase/client";

const MAX_SIDE = 1600; // px: plenty to read a license or a receipt, a fraction of a phone photo's size

/**
 * Shrinks a phone photo to a JPEG of at most 1600px on its longest side.
 * Falls back to the original file if the browser can't decode it.
 */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85)
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

/**
 * Uploads a photo (license, ID, selfie, vehicle papers or listing photo) from
 * the browser straight to the user's own folder (storage policies only allow
 * `<user id>/...`). All buckets are private except vehicle-photos.
 * Going direct avoids sending photos through a server action, which has a
 * small body size limit. Returns the stored path.
 */
export async function uploadPrivatePhoto(
  bucket: "licenses" | "selfies" | "ids" | "payment-proofs" | "vehicle-docs" | "vehicle-photos",
  userId: string,
  name: string,
  file: File
): Promise<string> {
  const body = await shrink(file);
  const isJpeg = body.type === "image/jpeg";
  const ext = isJpeg ? "jpg" : (file.name.split(".").pop() || "img").toLowerCase();
  // A new name each time: there's no overwrite (update) policy on these buckets.
  const path = `${userId}/${name}-${Date.now()}.${ext}`;

  const { error } = await createClient()
    .storage.from(bucket)
    .upload(path, body, { contentType: body.type || file.type, upsert: false });
  if (error) throw new Error(`Couldn't upload the photo: ${error.message}`);
  return path;
}
