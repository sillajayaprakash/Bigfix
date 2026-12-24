import "dotenv/config";
import { createServer } from "node:http";
import { buildApp } from "./build-app.js";
import {
  ensureAttachmentIndexes,
  ensureAuthIndexes,
  ensureCollaborationIndexes,
  ensureInvitationIndexes,
  ensureIssueIndexes,
  ensureWorkspaceProjectIndexes,
} from "./auth/collections.js";
import { createAuthRouter } from "./auth/router.js";
import { createWorkspaceProjectRouter } from "./workspaces/router.js";
import { createIssueRouter } from "./issues/router.js";
import { createInvitationRouter } from "./invitations/router.js";
import { createCollaborationRouter } from "./collaboration/router.js";
import {
  cleanupStaleTempFiles,
  createAttachmentRouter,
  getDefaultUploadDir,
} from "./attachments/router.js";
import { createSettingsRouter } from "./auth/settings-router.js";
import { createRealtimeHub } from "./realtime/socket.js";
import {
  parseSmtpConfiguration,
  startVerificationEmailWorker,
} from "./auth/outbox.js";
import { loadEncryptionKey } from "./auth/crypto.js";
import { connectDatabase } from "./database.js";

async function startServer(): Promise<void> {
  const port = Number(process.env.API_PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("API_PORT must be an integer from 1 through 65535.");
  }

  const configuredWebOrigin = new URL(
    process.env.WEB_ORIGIN ?? "http://127.0.0.1:3000",
  );
  if (
    configuredWebOrigin.pathname !== "/" ||
    configuredWebOrigin.search ||
    configuredWebOrigin.hash ||
    configuredWebOrigin.username ||
    configuredWebOrigin.password
  ) {
    throw new Error(
      "WEB_ORIGIN must be an origin without a path or credentials.",
    );
  }
  const webOrigin = configuredWebOrigin.origin;
  const encryptionKey = loadEncryptionKey();
  const smtp = parseSmtpConfiguration();
  const { client, db } = await connectDatabase();
  await ensureAuthIndexes(db);
  await ensureWorkspaceProjectIndexes(db);
  await ensureIssueIndexes(db);
  await ensureInvitationIndexes(db);
  await ensureCollaborationIndexes(db);
  await ensureAttachmentIndexes(db);
  const uploadDir = getDefaultUploadDir();
  await cleanupStaleTempFiles(uploadDir);

  const stopEmailWorker = startVerificationEmailWorker(
    db,
    encryptionKey,
    webOrigin,
    smtp,
  );
  const smtpOpts = process.env.SMTP_HOST
    ? {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 1025),
        secure: process.env.SMTP_SECURE === "true",
        from: process.env.MAIL_FROM ?? "BugTrack <no-reply@localhost>",
      }
    : undefined;
  const app = buildApp(db, {
    encryptionKey,
    webOrigin,
    emailDeliveryConfigured: Boolean(smtp.host),
    uploadDir,
    ...(smtpOpts ? { smtp: smtpOpts } : {}),
  });
  const httpServer = createServer(app);
  const realtime = createRealtimeHub(httpServer, db, webOrigin);
  void realtime;
  const server = httpServer.listen(port, "127.0.0.1", () => {
    console.log(`BugTrack API listening on http://127.0.0.1:${port}`);
  });

  const shutdown = (): void => {
    stopEmailWorker();
    server.close(() => {
      void client.close();
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void startServer().catch((error: unknown) => {
  console.error("API startup failed", {
    errorType: error instanceof Error ? error.name : "UnknownStartupError",
  });
  process.exitCode = 1;
});
