import express from "express";
import path from "node:path";
import { app } from "./server/app.js";
import { startOrderStatusSimulator } from "./server/commerce.js";

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  startOrderStatusSimulator();

  const isProd = process.env.NODE_ENV === "production" || process.argv.includes("--prod");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path === "/mcp") {
        next();
        return;
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Twiggy Genie server running on http://localhost:${PORT} (MCP at /mcp)`);
  });
}

void startServer();
