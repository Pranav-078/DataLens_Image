
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { config } from "../../config.js";
import { AppError, Errors } from "../../errors/AppError.js";
import { ErrorCode } from "../../errors/errorCodes.js";
import { profileImageArchive } from "./imageProfilerClient.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.MAX_FILE_SIZE_BYTES,
    files: 1,
    fields: 0,
  },
});

export function imageArchiveUpload(
  req: Request,
  res: Response,
  next: NextFunction
) {
  upload.single("archive")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        next(
          Errors.fileTooLarge(
            "image archive",
            config.MAX_FILE_SIZE_BYTES + 1,
            config.MAX_FILE_SIZE_BYTES
          )
        );
        return;
      }

      next(
        new AppError(
          ErrorCode.VALIDATION_FAILED,
          "Upload exactly one ZIP archive in the 'archive' field."
        )
      );
      return;
    }

    next(err);
  });
}

export async function postAnalyzeImages(req: Request, res: Response) {
  const file = req.file;

  if (!file) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      "Choose one ZIP archive containing images."
    );
  }

  if (!file.originalname.toLowerCase().endsWith(".zip")) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      "Only .zip archives are accepted for image analysis."
    );
  }

  if (file.size === 0) {
    throw Errors.emptyFile(file.originalname);
  }

  // Validate ZIP file signature.
  const signature = file.buffer
    .subarray(0, 4)
    .toString("hex")
    .toLowerCase();

  const validZipSignatures = new Set([
    "504b0304",
    "504b0506",
    "504b0708",
  ]);

  if (!validZipSignatures.has(signature)) {
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      "The uploaded file is not a valid ZIP archive."
    );
  }

  const result = await profileImageArchive(
    file.buffer,
    file.originalname
  );

  res.status(200).json(result);
}
