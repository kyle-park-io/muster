import Fastify, { type FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import type {
  ActionResponse,
  LogsResponse,
  OverviewResponse,
  PlatformInfo,
  ScheduleAction,
} from "../shared/types.js";
import { findAdapter } from "./adapters/index.js";
import type { SchedulerAdapter } from "./adapters/types.js";
import { detectPlatforms } from "./platform.js";

export interface AppOptions {
  adapters: SchedulerAdapter[];
  platform: PlatformInfo;
  hostname: string;
  port: number;
  logger?: boolean;
  // 빌드한 화면(dist/client) 폴더. 주면 API와 같은 포트에서 화면도 보낸다.
  clientRoot?: string;
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { adapters, platform, hostname, port } = options;
  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 16 * 1024,
    // 작업 id는 「소스:환경:유닛 이름」이고, systemd 유닛 이름은 255자까지 된다(systemd.unit(5)).
    // Fastify 기본값 100자로는 긴 timer 이름의 로그와 켜기, 끄기, 실행이 모두 거절됐다. 인코딩해 세 배로 늘어도 들게 둔다.
    routerOptions: { maxParamLength: 1024 },
  });
  const allowedOrigins = new Set([
    "http://127.0.0.1:4317",
    "http://localhost:4317",
    `http://127.0.0.1:${port}`,
    `http://localhost:${port}`,
  ]);

  app.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api/") || request.method === "GET") return;
    const origin = request.headers.origin;
    if (origin && !allowedOrigins.has(origin)) {
      return reply.code(403).send({ message: "허용되지 않은 요청 출처입니다." });
    }
    if (request.headers["content-type"] !== "application/json") {
      return reply.code(415).send({ message: "JSON 요청만 허용됩니다." });
    }
  });

  app.get("/api/overview", async (): Promise<OverviewResponse> => {
    const snapshots = await Promise.all(adapters.map((adapter) => adapter.collect()));
    return {
      generatedAt: new Date().toISOString(),
      hostname,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      platform,
      platforms: detectPlatforms(platform),
      sources: snapshots.map((snapshot) => snapshot.source),
      schedules: snapshots.flatMap((snapshot) => snapshot.schedules),
    };
  });

  app.get<{ Params: { id: string } }>(
    "/api/schedules/:id/logs",
    async (request, reply): Promise<LogsResponse> => {
      const adapter = findAdapter(adapters, request.params.id);
      if (!adapter) return reply.code(404).send({ available: false, lines: [], message: "소스를 찾지 못했습니다." });
      return adapter.logs(request.params.id);
    },
  );

  app.post<{
    Params: { id: string };
    Body: { action?: ScheduleAction };
  }>("/api/schedules/:id/actions", async (request, reply): Promise<ActionResponse> => {
    const { action } = request.body;
    if (!action || !["enable", "disable", "run"].includes(action)) {
      return reply.code(400).send({ ok: false, message: "올바르지 않은 작업입니다." });
    }
    const adapter = findAdapter(adapters, request.params.id);
    if (!adapter) return reply.code(404).send({ ok: false, message: "소스를 찾지 못했습니다." });
    const message = await adapter.action(request.params.id, action);
    return { ok: true, message };
  });

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);
    const message = error instanceof Error ? error.message : "요청을 처리하지 못했습니다.";
    return reply.code(400).send({ ok: false, message });
  });

  if (options.clientRoot) {
    await app.register(fastifyStatic, { root: options.clientRoot, wildcard: false });
    app.get("/*", (_request, reply) => reply.sendFile("index.html"));
  }

  return app;
}
