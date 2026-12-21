import express from "express";

export const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

app.get("/health/live", (_request, response) => {
  response.status(200).json({ status: "ok" });
});
