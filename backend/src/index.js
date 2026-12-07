/*
 * Express server entry point: CORS + JSON parsing, health check,
 * knowledge routes, and a last-resort error handler.
 */
import cors from "cors";
import express from "express";
import { config } from "./config.js";
import knowledgeRoutes from "./routes/knowledge.js";

const app = express();

// Allow configured origins, plus any local Vite dev server port.
function isAllowedOrigin(origin) {
  if (!origin) return true;
  const configured = String(config.corsOrigin || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (configured.includes(origin) || configured.includes("*")) return true;
  // Vite moves to 5174, 5175, … when 5173 is already taken.
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
}

app.use(
  cors({
    origin(origin, callback) {
      callback(null, isAllowedOrigin(origin));
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "32mb" }));

// Health check, including whether the RAG services are configured.
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    message: "Backend is running",
    knowledge: Boolean(
      config.pineconeApiKey && config.pineconeIndexHost && config.groqApiKey,
    ),
    rag: {
      candidateK: config.ragCandidateK,
      contextK: config.ragContextK,
      chunkTokens: config.chunkTokens,
    },
  });
});

// All knowledge routes live under /api/knowledge.
app.use("/api/knowledge", knowledgeRoutes);

// Last-resort error handler: log and return a generic 500.
app.use((err, _req, res, _next) => {
  console.error("[server]", err);
  res.status(500).json({ error: "Internal server error." });
});

// Start the server and report whether the RAG services are configured.
app.listen(config.port, () => {
  console.log(`Server running on http://localhost:${config.port}`);
  console.log(
    `Knowledge RAG: ${
      config.pineconeApiKey && config.groqApiKey ? "configured" : "missing env"
    }`,
  );
});
