import http from "http";
import { assertProductionSecrets, env } from "./config/env.js";
import { initRedis } from "./config/redis.js";
import { createApp } from "./app.js";
import { initWebSocketServer } from "./realtime/wsServer.js";

assertProductionSecrets();
initRedis();

const app = createApp();
const server = http.createServer(app);
initWebSocketServer(server);

server.listen(env.API_PORT, () => {
  console.log(`HospitAI API listening on http://localhost:${env.API_PORT} (WS at /ws)`);
});
