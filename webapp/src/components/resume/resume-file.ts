import { MAX_FILE_BYTES, type AgentError } from "@/lib/resume-agent";

const MAX_SIDE = 2200;

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(blob);
  });
}

/** The picked file as the agent takes it: a PDF as it is, a photo turned
 * upright and scaled to what is readable (a phone's photo is many times
 * that). */
export async function readResumeFile(
  file: File,
): Promise<{ fileBase64: string; mimeType: string } | { error: AgentError }> {
  if (file.type === "application/pdf")
    return file.size > MAX_FILE_BYTES
      ? { error: "file_too_large" }
      : { fileBase64: await base64(file), mimeType: file.type };
  if (!file.type.startsWith("image/")) return { error: "unsupported_type" };
  try {
    const image = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return { error: "unsupported_type" };
    // A transparent screenshot must not become black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", 0.86),
    );
    return blob
      ? { fileBase64: await base64(blob), mimeType: "image/jpeg" }
      : { error: "unsupported_type" };
  } catch {
    return { error: "unsupported_type" };
  }
}
