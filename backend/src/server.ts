import http from "node:http";
import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { closeRedis, initRedis } from "./lib/redis";
import {
  startMarketSimulator,
  stopMarketSimulator,
} from "./services/marketSimulator";
import { realtimeBus } from "./services/realtimeEvents";
import { attachWebSocketServer } from "./ws/wsServer";

const app = createApp();
const server = http.createServer(app);
const wsServer = attachWebSocketServer(server);

async function bootstrap() {
  const redisConnected = await initRedis();
  if (redisConnected) {
    await realtimeBus.enableRedisPubSub();
  }

  server.listen(env.port, () => {
    console.log(
      `[PSX Simulator API] Listening on http://localhost:${env.port} (${env.nodeEnv})`
    );
    console.log(
      `[PSX Simulator WS] WebSocket endpoint at ws://localhost:${env.port}/ws`
    );
    startMarketSimulator();
  });
}

void bootstrap();

let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`[PSX Simulator API] Received ${signal}, shutting down...`);
  const forceExitTimer = setTimeout(() => {
    console.warn("[PSX Simulator API] Forced exit after shutdown timeout.");
    process.exit(1);
  }, 5000);
  forceExitTimer.unref();

  stopMarketSimulator();
  await realtimeBus.disableRedisPubSub();
  await wsServer.close();
  await closeRedis();
  server.closeAllConnections?.();
  server.close(async () => {
    clearTimeout(forceExitTimer);
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
