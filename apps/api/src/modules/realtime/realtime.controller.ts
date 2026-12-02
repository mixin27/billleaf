import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Req,
  Res,
} from "@nestjs/common"
import { ApiOkResponse, ApiTags } from "@nestjs/swagger"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { FastifyReply, FastifyRequest } from "fastify"

import { SessionOnly } from "../../common/decorators/require-permission.decorator.js"
import { RealtimeService } from "./realtime.service.js"

/** A comment line every 25 s keeps proxies from closing a quiet stream. */
export const HEARTBEAT_MS = 25_000

@ApiTags("realtime")
@SessionOnly()
@Controller({ path: "realtime", version: "1" })
export class RealtimeController {
  constructor(private readonly realtime: RealtimeService) {}

  /**
   * Your live updates as Server-Sent Events (ADR-0025): one JSON event per
   * message (`RealtimeEvent`), for every workspace you're in. Signed-in
   * sessions only; reconnect after 5 s if it drops.
   */
  @Get("stream")
  @ApiOkResponse({
    description: "text/event-stream of RealtimeEvent JSON messages",
  })
  async stream(
    @Session() session: UserSession,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply
  ) {
    const res = reply.raw
    const write = (chunk: string) => {
      if (!res.writableEnded && !res.destroyed) res.write(chunk)
    }
    const stop = await this.realtime.listen(
      session.user.id,
      (msg) => write(`data: ${msg}\n\n`),
      () => res.end()
    )
    if (!stop)
      throw new HttpException(
        {
          message: "Too many live connections. Close a tab and try again.",
          code: "too_many_streams",
        },
        HttpStatus.TOO_MANY_REQUESTS
      )
    // From here Fastify leaves the response to us; keep the CORS and
    // security headers it has already set.
    reply.hijack()
    res.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    })
    write("retry: 5000\n: connected\n\n")
    const ping = setInterval(() => write(": ping\n\n"), HEARTBEAT_MS)
    req.raw.once("close", () => {
      clearInterval(ping)
      stop()
    })
  }
}
