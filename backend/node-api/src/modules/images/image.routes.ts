
import { Router } from "express";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import {
  imageArchiveUpload,
  postAnalyzeImages,
} from "./image.controller.js";

export const imagesRouter = Router();

imagesRouter.post(
  "/images/analyze",
  imageArchiveUpload,
  asyncHandler(postAnalyzeImages)
);
