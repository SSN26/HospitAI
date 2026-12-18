import { Server as HttpServer } from "http";
import { WebSocket, WebSocketServer } from "ws";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AccessTokenPayload } from "../middleware/auth.js";

interface AuthedSocket {
  ws: WebSocket;
  tenantId: string | null;
  userId: string;
  role: string;
}

const clients = new Set<AuthedSocket>();

export function initWebSocketServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws, req) => {
    try {
      const url = new URL(req.url ?? "/ws", "http://localhost");
      const token = url.searchParams.get("token");
      if (!token) {
        ws.close(1008, "Missing token");
        return;
      }
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
      const client: AuthedSocket = {
        ws,
        tenantId: decoded.tenantId,
        userId: decoded.sub,
        role: decoded.role,
      };
      clients.add(client);

      ws.send(
        JSON.stringify({
          type: "CONNECTED",
          tenantId: client.tenantId,
          timestamp: new Date().toISOString(),
        })
      );

      ws.on("close", () => {
        clients.delete(client);
      });
    } catch {
      ws.close(1008, "Unauthorized");
    }
  });

  return wss;
}

export function broadcastToTenant(
  tenantId: string,
  eventType: string,
  payload: Record<string, unknown>
): void {
  const msg = JSON.stringify({
    type: eventType,
    tenantId,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of clients) {
    if (client.tenantId === tenantId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
  }
}
