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
import { getDefaultUploadDir, cleanupStaleTempFiles } from "./attachments/router.js";
import { createRealtimeHub } from "./realtime/socket.js";
import {
  parseSmtpConfiguration,
  startVerificationEmailWorker,
} from "./auth/outbox.js";
import { loadEncryptionKey } from "./auth/crypto.js";
import { connectDatabase } from "./database.js";

export function resolveServerListenConfig(
  env: NodeJS.ProcessEnv = process.env,
): { port: number; host: string } {
  const isProduction = env.NODE_ENV === "production";
  const rawPort = isProduction
    ? (env.PORT ?? env.API_PORT ?? "4000")
    : (env.API_PORT ?? env.PORT ?? "4000");
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT / API_PORT must be an integer from 1 through 65535.");
  }
  const host = env.HOST?.trim() || (isProduction ? "0.0.0.0" : "127.0.0.1");
  return { port, host };
}

async function startServer(): Promise<void> {
  const { port, host } = resolveServerListenConfig(process.env);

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
  const server = httpServer.listen(port, host, () => {
    console.log(`BugTrack API listening on http://${host}:${port}`);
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
    message: error instanceof Error ? error.message : String(error),
    ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
  });
  process.exitCode = 1;
});
