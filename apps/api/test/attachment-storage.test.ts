import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { S3Client } from "@aws-sdk/client-s3";
import type { Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  createAttachmentStorage,
  LocalAttachmentStorage,
  R2AttachmentStorage,
} from "../src/attachments/storage.js";

describe("AttachmentStorage", () => {
  it("defaults to LocalAttachmentStorage when ATTACHMENT_STORAGE is unset", () => {
    delete process.env.ATTACHMENT_STORAGE;
    const storage = createAttachmentStorage(os.tmpdir());
    expect(storage).toBeInstanceOf(LocalAttachmentStorage);
    expect(storage.kind).toBe("local");
  });

  it("throws when ATTACHMENT_STORAGE=r2 without required R2 credentials", () => {
    process.env.ATTACHMENT_STORAGE = "r2";
    delete process.env.R2_ACCOUNT_ID;
    expect(() => createAttachmentStorage(os.tmpdir())).toThrow(/R2_ACCOUNT_ID/);
    delete process.env.ATTACHMENT_STORAGE;
  });

  it("uploads, downloads, and deletes via mocked S3Client in R2AttachmentStorage", async () => {
    const sendSpy = vi.spyOn(S3Client.prototype, "send").mockImplementation(async (cmd) => {
      const name = cmd.constructor.name;
      if (name === "GetObjectCommand") {
        return { Body: Readable.from([Buffer.from("hello-r2")]) };
      }
      return {};
    });

    try {
      const r2 = new R2AttachmentStorage({
        accountId: "acc123",
        accessKeyId: "key123",
        secretAccessKey: "secret123",
        bucketName: "bugtrack-test",
      });

      const tmpFile = path.join(os.tmpdir(), `r2-test-${Date.now()}.txt`);
      await fsp.writeFile(tmpFile, "hello-r2");
      await r2.put(tmpFile, "obj-1.bin", "text/plain");
      await expect(fsp.access(tmpFile)).rejects.toThrow();

      const chunks: Buffer[] = [];
      const mockRes = new (await import("node:events")).EventEmitter() as unknown as Response;
      (mockRes as unknown as { write: (c: Buffer) => boolean }).write = (c: Buffer) => {
        chunks.push(Buffer.from(c));
        return true;
      };
      (mockRes as unknown as { end: () => Response }).end = () => {
        mockRes.emit("finish");
        return mockRes;
      };
      await r2.send(mockRes, "obj-1.bin");
      expect(Buffer.concat(chunks).toString("utf8")).toBe("hello-r2");

      await r2.remove("obj-1.bin");
      expect(sendSpy).toHaveBeenCalledTimes(3);
    } finally {
      sendSpy.mockRestore();
    }
  });
});
