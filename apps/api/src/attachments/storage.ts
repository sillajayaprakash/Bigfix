import { once } from "node:events";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Response } from "express";

export interface AttachmentStorage {
  readonly kind: "local" | "r2";
  put(tempPath: string, storageName: string, contentType: string): Promise<void>;
  send(response: Response, storageName: string): Promise<void>;
  remove(storageName: string): Promise<void>;
}

export class LocalAttachmentStorage implements AttachmentStorage {
  readonly kind = "local" as const;

  constructor(private readonly uploadDir: string) {}

  async put(tempPath: string, storageName: string): Promise<void> {
    const finalPath = path.join(this.uploadDir, storageName);
    await fsp.rename(tempPath, finalPath);
  }

  async send(response: Response, storageName: string): Promise<void> {
    const filePath = path.join(this.uploadDir, storageName);
    await new Promise<void>((resolve, reject) => {
      response.sendFile(filePath, (err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  }

  async remove(storageName: string): Promise<void> {
    const filePath = path.join(this.uploadDir, storageName);
    await fsp.unlink(filePath);
  }
}

export interface R2StorageConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

export class R2AttachmentStorage implements AttachmentStorage {
  readonly kind = "r2" as const;
  private readonly client: S3Client;
  private readonly bucketName: string;

  constructor(config: R2StorageConfig) {
    this.bucketName = config.bucketName;
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async put(tempPath: string, storageName: string, contentType: string): Promise<void> {
    const stream = fs.createReadStream(tempPath);
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: storageName,
          Body: stream,
          ContentType: contentType,
        }),
      );
    } finally {
      if (!stream.closed) {
        const closedPromise = once(stream, "close").catch(() => {});
        stream.destroy();
        await closedPromise;
      }
      await fsp.unlink(tempPath).catch(() => {});
    }
  }

  async send(response: Response, storageName: string): Promise<void> {
    const result = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: storageName,
      }),
    );
    if (!result.Body) {
      throw new Error("R2 GetObject returned an empty body.");
    }
    const body = result.Body;
    const nodeStream =
      body instanceof Readable
        ? body
        : Readable.fromWeb(body.transformToWebStream() as Parameters<typeof Readable.fromWeb>[0]);

    await new Promise<void>((resolve, reject) => {
      nodeStream.on("error", reject);
      response.on("finish", resolve);
      response.on("error", reject);
      nodeStream.pipe(response);
    });
  }

  async remove(storageName: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: storageName,
      }),
    );
  }
}

export function createAttachmentStorage(uploadDir: string): AttachmentStorage {
  const mode = process.env.ATTACHMENT_STORAGE?.trim().toLowerCase();
  if (mode === "r2") {
    const accountId = process.env.R2_ACCOUNT_ID?.trim();
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const bucketName = process.env.R2_BUCKET_NAME?.trim();
    if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
      throw new Error(
        "ATTACHMENT_STORAGE=r2 requires R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
      );
    }
    return new R2AttachmentStorage({
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
    });
  }
  return new LocalAttachmentStorage(uploadDir);
}
