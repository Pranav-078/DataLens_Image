
import { config } from "../../config.js";
import { Errors } from "../../errors/AppError.js";
import { logger } from "../../logger.js";

export type ImageAnalysisResult = {
  status: "analyzed";
  image_count: number;
  valid_image_count: number;
  corrupted_image_count: number;
  issue_count: number;
  issue_counts: Record<string, number>;
  assets: Array<Record<string, unknown>>;
  issues: Array<Record<string, unknown>>;
  visually_similar_pairs: Array<Record<string, unknown>>;
  settings: Record<string, unknown>;
  notes: string[];
};

function isImageAnalysisResult(
  value: unknown
): value is ImageAnalysisResult {
  if (!value || typeof value !== "object") return false;

  const v = value as Record<string, unknown>;

  return (
    v.status === "analyzed" &&
    typeof v.image_count === "number" &&
    typeof v.valid_image_count === "number" &&
    typeof v.corrupted_image_count === "number" &&
    typeof v.issue_count === "number" &&
    typeof v.issue_counts === "object" &&
    v.issue_counts !== null &&
    Array.isArray(v.assets) &&
    Array.isArray(v.issues) &&
    Array.isArray(v.visually_similar_pairs) &&
    Array.isArray(v.notes)
  );
}

/**
 * Calls the private FastAPI image analyzer.
 * The browser never calls Python directly.
 */
export async function profileImageArchive(
  buffer: Buffer,
  filename: string
): Promise<ImageAnalysisResult> {
  const form = new FormData();

  form.append(
    "file",
    new Blob([new Uint8Array(buffer)], {
      type: "application/zip",
    }),
    filename
  );

  const controller = new AbortController();

  const timeoutMs = Math.max(
    config.PROFILER_TIMEOUT_MS,
    300_000
  );

  const timeout = setTimeout(
    () => controller.abort(),
    timeoutMs
  );

  let response: Response;

  try {
    response = await fetch(
      `${config.PROFILER_BASE_URL}/internal/profile/images`,
      {
        method: "POST",
        body: form,
        signal: controller.signal,
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw Errors.profilerTimeout(timeoutMs, err);
    }

    throw Errors.profilerUnavailable(err);
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 501) {
    throw Errors.profilerNotImplemented();
  }

  if (response.status >= 500) {
    throw Errors.profilerError(response.status);
  }

  const body: unknown = await response.json().catch((err) => {
    logger.warn(
      { err },
      "Image profiler returned non-JSON response"
    );
    return null;
  });

  if (!response.ok) {
    const detail =
      body &&
        typeof body === "object" &&
        "detail" in body
        ? String((body as { detail: unknown }).detail)
        : `upstream returned ${response.status}`;

    throw Errors.profilerBadResponse(detail);
  }

  if (!isImageAnalysisResult(body)) {
    logger.warn(
      { body },
      "Image profiler returned an unexpected response shape"
    );

    throw Errors.profilerBadResponse(
      "Image-analysis response did not match the expected contract."
    );
  }

  return body;
}
