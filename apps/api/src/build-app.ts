import type { Db } from "mongodb";
import { createApp } from "./app.js";
import { createAttachmentRouter, getDefaultUploadDir } from "./attachments/router.js";
import { createReleaseRouter } from "./releases/router.js";
import { createAuthRouter } from "./auth/router.js";
import { createSettingsRouter } from "./auth/settings-router.js";
import { createCollaborationRouter } from "./collaboration/router.js";
import { createInvitationRouter } from "./invitations/router.js";
import { createIssueRouter } from "./issues/router.js";
import type { RealtimeHub } from "./realtime/socket.js";
import { createWorkspaceProjectRouter } from "./workspaces/router.js";

export interface BuildAppOptions {
  encryptionKey: Buffer;
  webOrigin: string;
  emailDeliveryConfigured: boolean;
  realtime?: RealtimeHub;
  rateLimitMax?: number;
  uploadDir?: string;
  smtp?: {
    host: string;
    port: number;
    secure: boolean;
    from: string;
  };
}

export function buildApp(db: Db, options: BuildAppOptions) {
  const authRouter = createAuthRouter(db, {
    encryptionKey: options.encryptionKey,
    webOrigin: options.webOrigin,
    emailDeliveryConfigured: options.emailDeliveryConfigured,
    ...(options.realtime ? { realtime: options.realtime } : {}),
  });
  const settingsRouter = createSettingsRouter(db, {
    webOrigin: options.webOrigin,
    encryptionKey: options.encryptionKey,
    ...(options.realtime ? { realtime: options.realtime } : {}),
    ...(options.rateLimitMax !== undefined
      ? { rateLimitMax: options.rateLimitMax }
      : {}),
    ...(options.smtp ? { smtp: options.smtp } : {}),
  });
  authRouter.use(settingsRouter);

  const workspaceProjectRouter = createWorkspaceProjectRouter(
    db,
    options.webOrigin,
  );
  const issueRouter = createIssueRouter(db, options.webOrigin);
  const invitationRouter = createInvitationRouter(db, {
    webOrigin: options.webOrigin,
    ...(options.realtime ? { realtime: options.realtime } : {}),
    ...(options.smtp ? { smtp: options.smtp } : {}),
  });
  const collaborationRouter = createCollaborationRouter(db, options.realtime);
  const attachmentRouter = createAttachmentRouter(
    db,
    options.uploadDir ?? getDefaultUploadDir(),
  );

  const releaseRouter = createReleaseRouter(db, db.client);

  return createApp(
    authRouter,
    options.webOrigin,
    workspaceProjectRouter,
    issueRouter,
    releaseRouter,
    invitationRouter,
    collaborationRouter,
    attachmentRouter,
  );
}
