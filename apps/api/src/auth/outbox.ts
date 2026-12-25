import { randomUUID } from "node:crypto";
import { createTransport } from "nodemailer";
import { type Db } from "mongodb";
import { decryptSecret, hashToken } from "./crypto.js";
import {
  type UserDocument,
  type VerificationEmailOutboxDocument,
  type VerificationTokenDocument,
} from "./collections.js";

interface VerificationEmail {
  to: string;
  subject: string;
  text: string;
}

type SendVerificationEmail = (email: VerificationEmail) => Promise<unknown>;

export async function dispatchVerificationEmailOnce(
  db: Db,
  encryptionKey: Buffer,
  webOrigin: string,
  sendEmail: SendVerificationEmail,
  now = new Date(),
): Promise<"empty" | "sent" | "retrying" | "failed" | "expired"> {
  const outbox =
    db.collection<VerificationEmailOutboxDocument>("outbox_events");
  const leaseId = randomUUID();
  const event = await outbox.findOneAndUpdate(
    {
      type: { $in: ["verification_email", "password_reset"] },
      $or: [
        { status: "pending", availableAt: { $lte: now } },
        { status: "processing", leaseExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        status: "processing",
        leaseId,
        leaseExpiresAt: new Date(now.getTime() + 60_000),
      },
      $inc: { attempts: 1 },
    },
    {
      sort: { availableAt: 1, createdAt: 1 },
      returnDocument: "after",
      includeResultMetadata: false,
    },
  );

  if (!event) {
    return "empty";
  }

  if (!event.recipient || !event.name || !event.payload?.token) {
    await outbox.updateOne(
      { _id: event._id, leaseId },
      {
        $set: { status: "failed", lastErrorType: "InvalidOutboxPayload" },
        $unset: {
          leaseId: "",
          leaseExpiresAt: "",
          payload: "",
          recipient: "",
          name: "",
        },
      },
    );
    console.error("Verification email outbox payload is incomplete", {
      outboxEventId: event._id.toString(),
    });
    return "failed";
  }

  let token: string;
  try {
    token = decryptSecret(event.payload.token, encryptionKey);
  } catch (error) {
    await outbox.updateOne(
      { _id: event._id, leaseId },
      {
        $set: {
          status: "failed",
          lastErrorType:
            error instanceof Error ? error.name : "InvalidEncryptedToken",
        },
        $unset: {
          leaseId: "",
          leaseExpiresAt: "",
          payload: "",
          recipient: "",
          name: "",
        },
      },
    );
    console.error("Verification email token could not be decrypted", {
      outboxEventId: event._id.toString(),
      errorType: error instanceof Error ? error.name : "InvalidEncryptedToken",
    });
    return "failed";
  }
  const isPasswordReset = event.type === "password_reset";
  const tokenValid = isPasswordReset
    ? Boolean(
        await db.collection<UserDocument>("users").findOne({
          email: event.recipient,
          isActive: true,
          passwordResetTokenHash: hashToken(token),
          passwordResetExpiresAt: { $gt: now },
        }),
      )
    : Boolean(
        await db
          .collection<VerificationTokenDocument>("verification_tokens")
          .findOne({
            tokenHash: hashToken(token),
            expiresAt: { $gt: now },
          }),
      );

  if (!tokenValid) {
    await outbox.updateOne(
      { _id: event._id, leaseId },
      {
        $set: { status: "expired" },
        $unset: {
          leaseId: "",
          leaseExpiresAt: "",
          payload: "",
          recipient: "",
          name: "",
        },
      },
    );
    return "expired";
  }

  try {
    if (isPasswordReset) {
      const resetUrl = `${webOrigin.replace(/\/$/, "")}/#reset=${token}`;
      await sendEmail({
        to: event.recipient,
        subject: "Reset your BugTrack password",
        text: `Hello ${event.name},\n\nReset your BugTrack password by opening this link:\n${resetUrl}\n\nThis link expires in 1 hour. If you did not request a password reset, you can ignore this message.`,
      });
    } else {
      const verificationUrl = new URL("/", webOrigin);
      verificationUrl.hash = `verify=${encodeURIComponent(token)}`;
      await sendEmail({
        to: event.recipient,
        subject: "Verify your BugTrack email",
        text: `Hello ${event.name},\n\nVerify your email address by opening this link:\n${verificationUrl.toString()}\n\nThis link expires in 24 hours. If you did not create this account, you can ignore this message.`,
      });
    }
  } catch (error) {
    const attempts = event.attempts;
    const isTerminal = attempts >= 5;
    const retryDelayMs = Math.min(60_000 * 2 ** (attempts - 1), 3_600_000);
    const update = await outbox.updateOne(
      { _id: event._id, leaseId },
      {
        $set: {
          status: isTerminal ? "failed" : "pending",
          availableAt: new Date(now.getTime() + retryDelayMs),
          lastErrorType:
            error instanceof Error ? error.name : "UnknownDeliveryError",
        },
        $unset: { leaseId: "", leaseExpiresAt: "" },
      },
    );

    if (update.modifiedCount === 1) {
      console.error("Verification email delivery failed", {
        outboxEventId: event._id.toString(),
        attempt: attempts,
        terminal: isTerminal,
        errorType: error instanceof Error ? error.name : "UnknownDeliveryError",
      });
    }

    return isTerminal ? "failed" : "retrying";
  }

  await outbox.updateOne(
    { _id: event._id, leaseId },
    {
      $set: { status: "sent", sentAt: now },
      $unset: {
        leaseId: "",
        leaseExpiresAt: "",
        payload: "",
        recipient: "",
        name: "",
      },
    },
  );
  return "sent";
}

export interface SmtpConfiguration {
  host?: string;
  port?: number;
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
}

export function startVerificationEmailWorker(
  db: Db,
  encryptionKey: Buffer,
  webOrigin: string,
  smtp: SmtpConfiguration,
): () => void {
  if (!smtp.host) {
    console.info(
      "Verification email delivery is disabled; outbox items remain queued until SMTP is configured.",
    );
    return () => undefined;
  }

  const transport = createTransport({
    host: smtp.host,
    port: smtp.port ?? 1025,
    secure: smtp.secure,
    ...(smtp.user && smtp.password
      ? { auth: { user: smtp.user, pass: smtp.password } }
      : {}),
  });
  let dispatching = false;

  const poll = async (): Promise<void> => {
    if (dispatching) {
      return;
    }
    dispatching = true;
    try {
      for (let dispatched = 0; dispatched < 20; dispatched += 1) {
        const result = await dispatchVerificationEmailOnce(
          db,
          encryptionKey,
          webOrigin,
          async (email) => transport.sendMail({ ...email, from: smtp.from }),
        );
        if (result === "empty") {
          break;
        }
      }
    } catch (error) {
      console.error("Verification email outbox polling failed", {
        errorType: error instanceof Error ? error.name : "UnknownPollingError",
      });
    } finally {
      dispatching = false;
    }
  };

  void poll();
  const timer = setInterval(() => void poll(), 5_000);
  timer.unref();
  return () => clearInterval(timer);
}

export function parseSmtpConfiguration(
  env: NodeJS.ProcessEnv = process.env,
): SmtpConfiguration {
  const port = env.SMTP_PORT ? Number(env.SMTP_PORT) : 1025;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("SMTP_PORT must be an integer from 1 through 65535.");
  }
  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
    throw new Error("SMTP_USER and SMTP_PASSWORD must be configured together.");
  }

  const host = env.SMTP_HOST?.trim();
  if (host && !["127.0.0.1", "localhost", "::1"].includes(host.toLowerCase())) {
    throw new Error(
      "SMTP_HOST must be loopback-only; hosted email is outside local Phase 1.",
    );
  }

  return {
    ...(host ? { host } : {}),
    port,
    secure: env.SMTP_SECURE === "true",
    ...(env.SMTP_USER ? { user: env.SMTP_USER } : {}),
    ...(env.SMTP_PASSWORD ? { password: env.SMTP_PASSWORD } : {}),
    from: env.MAIL_FROM?.trim() || "BugTrack <no-reply@localhost>",
  };
}
