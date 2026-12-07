import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
export const port = 43179;
type Handler = (route: string, payload: any) => Promise<unknown>;
export class Companion {
  private token = "";
  private starting?: Promise<void>;
  constructor(
    private folder: string,
    private dispatch: Handler,
  ) {}
  async resume() {
    try {
      this.token = (
        await readFile(join(this.folder, "browser-pairing"), "utf8")
      ).trim();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw e;
    }
    if (!/^[a-f0-9]{48}$/.test(this.token))
      throw Error("本机浏览器配对信息损坏。");
    await this.listen();
  }
  async pair() {
    if (!this.token) {
      const token = randomBytes(24).toString("hex");
      await writeFile(join(this.folder, "browser-pairing"), token, {
        mode: 0o600,
      });
      this.token = token;
    }
    await this.listen();
    return this.token;
  }
  private listen() {
    if (this.starting) return this.starting;
    const server = createServer(async (req, res) => {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      const reply = (status: number, data: unknown) => {
        res.writeHead(status);
        res.end(JSON.stringify(data));
      };
      const origin = req.headers.origin;
      if (
        req.headers.host !== "127.0.0.1:" + port ||
        (origin && !/^chrome-extension:\/\/[a-p]{32}$/.test(origin))
      )
        return reply(403, { error: "仅接受已配对的本机扩展。" });
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        return reply(405, { error: "请求格式无效。" });
      const given = Buffer.from(req.headers.authorization || ""),
        expected = Buffer.from("Bearer " + this.token);
      if (given.length !== expected.length || !timingSafeEqual(given, expected))
        return reply(401, { error: "配对码不匹配，请从桌面重新复制。" });
      try {
        const parts: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 64000) throw Error("片段太长。");
          parts.push(chunk);
        }
        const result = await this.dispatch(
          req.url || "",
          JSON.parse(Buffer.concat(parts).toString("utf8")),
        );
        reply(200, { result });
      } catch (e) {
        reply(400, {
          error: e instanceof Error ? e.message : "学习操作失败。",
        });
      }
    });
    server.requestTimeout = 30000;
    server.headersTimeout = 10000;
    this.starting = new Promise<void>((resolve, reject) => {
      server.once("error", (e) => {
        this.starting = undefined;
        reject(new Error("浏览器连接未启动：" + e.message, { cause: e }));
      });
      server.listen(port, "127.0.0.1", () => resolve());
    });
    return this.starting;
  }
}
