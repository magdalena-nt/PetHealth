import { type IncomingMessage, type Server, type ServerResponse, createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { pipeline } from "node:stream";
import { APP_URL } from "./environment";

const { hostname, port: appPort, host } = new URL(APP_URL);

type Mode = "working" | "failing" | "hanging";

/**
 * The app's server as one test sees it: it forwards to the real one, which the parallel tests share, but can be stopped
 * or made to misbehave. Its own port also gives the test its own service worker and device storage; cookies ignore ports.
 */
export class AppServer {
  #server: Server | null = null;
  #port = 0;
  #mode: Mode = "working";
  #held: (() => void)[] = [];
  /** Bodies sent in place of the real answers, by path. A promise holds its answer back. */
  readonly replaced = new Map<string, string | Promise<string>>();

  url(path: string): string {
    return `http://${hostname}:${this.#port}${path}`;
  }

  async start() {
    const server = createServer((incoming, outgoing) => {
      this.#handle(incoming, outgoing);
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      // The first start picks a free port, and later ones return to it.
      server.listen(this.#port, hostname, resolve);
    });
    this.#port = (server.address() as AddressInfo).port;
    this.#server = server;
  }

  /** From now on the browser's connections are refused. */
  async stop() {
    const server = this.#server;
    if (!server) return;
    this.#server = null;
    this.#held = [];
    await new Promise((resolve) => {
      server.close(resolve);
      // Otherwise the browser's idle connections would keep it running.
      server.closeAllConnections();
    });
  }

  /** "failing" answers everything with a 503; "hanging" answers only once the mode changes. */
  setMode(mode: Mode) {
    this.#mode = mode;
    for (const handle of this.#held.splice(0)) handle();
  }

  #handle(incoming: IncomingMessage, outgoing: ServerResponse) {
    if (this.#mode === "hanging") {
      this.#held.push(() => {
        this.#handle(incoming, outgoing);
      });
    } else if (this.#mode === "failing") {
      outgoing.writeHead(503, { "Content-Type": "text/html" }).end("<h1>Service unavailable</h1>");
    } else if (this.replaced.has(incoming.url ?? "")) {
      const type = incoming.url?.endsWith(".js") ? "text/javascript" : "text/html";
      void Promise.resolve(this.replaced.get(incoming.url ?? "")).then((body) => {
        outgoing.writeHead(200, { "Content-Type": type }).end(body);
      });
    } else {
      this.#forward(incoming, outgoing);
    }
  }

  #forward(incoming: IncomingMessage, outgoing: ServerResponse) {
    const { method, url: path, headers } = incoming;
    const forwarded = request({ hostname, port: appPort, method, path, headers: { ...headers, host } }, (response) => {
      if (outgoing.destroyed) {
        response.destroy();
        return;
      }
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      pipeline(response, outgoing, () => undefined);
    });
    forwarded.on("error", () => outgoing.destroy());
    // The browser may leave, or the test may stop this server, before the answer; that is not an error here.
    outgoing.on("close", () => forwarded.destroy());
    incoming.pipe(forwarded);
  }
}
