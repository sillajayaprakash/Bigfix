import cors from "cors";
import express from "express";
import type { Router } from "express";

export function createApp(
  authRouter?: Router,
  webOrigin = "http://127.0.0.1:3000",
  workspaceProjectRouter?: Router,
  issueRouter?: Router,
  invitationRouter?: Router,
  collaborationRouter?: Router,
  attachmentRouter?: Router,
  releaseRouter?: Router,
) {
  const app = express();
  if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
  }

  app.disable("x-powered-by");
  app.use(
    cors({
      origin: webOrigin,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    }),
  );
  app.use(express.json({ limit: "16kb" }));

  app.get("/health/live", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  if (authRouter) {
    app.use("/api/v1/auth", authRouter);
  }
  if (workspaceProjectRouter) {
    app.use("/api/v1", workspaceProjectRouter);
  }
  if (issueRouter) {
    app.use("/api/v1", issueRouter);
  }
  if (invitationRouter) {
    app.use("/api/v1", invitationRouter);
  }
  if (collaborationRouter) {
    app.use("/api/v1", collaborationRouter);
  }
  if (attachmentRouter) {
    app.use("/api/v1", attachmentRouter);
  }
  if (releaseRouter) {
    app.use("/api/v1", releaseRouter);
  }

  app.use((_request, response) => {
    response.status(404).json({
      success: false,
      message: "Route not found.",
      error: { code: "ROUTE_NOT_FOUND" },
    });
  });

  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      next: express.NextFunction,
    ) => {
      if (response.headersSent) {
        next(error);
        return;
      }

      if (error instanceof SyntaxError && "body" in error) {
        response.status(400).json({
          success: false,
          message: "Malformed JSON request body.",
          error: { code: "MALFORMED_REQUEST" },
        });
        return;
      }

      console.error("API request failed", {
        errorType: error instanceof Error ? error.name : "UnknownRequestError",
      });
      response.status(500).json({
        success: false,
        message: "An unexpected server error occurred.",
        error: { code: "INTERNAL_SERVER_ERROR" },
      });
    },
  );

  return app;
}

export const app = createApp();
