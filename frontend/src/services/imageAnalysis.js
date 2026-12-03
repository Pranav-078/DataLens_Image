
import { api } from "./api";

/**
 * Uploads an image ZIP through the authenticated Node API.
 */
export const analyzeImageArchive = (file) => {
  const body = new FormData();

  body.append("archive", file);

  return api.post("/images/analyze", body, {
    timeout: 300000,
  });
};
