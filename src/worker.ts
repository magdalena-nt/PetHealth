import server from "@astrojs/cloudflare/entrypoints/server";

interface AstroWorker {
  fetch(request: Request, env: unknown, context: unknown): Promise<Response>;
}

const astroWorker: AstroWorker = server;
const confirmationPath = "/api/auth/confirm";
const securityHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

export default {
  async fetch(request: Request, env: unknown, context: unknown): Promise<Response> {
    const response = await astroWorker.fetch(request, env, context);

    if (request.method !== "POST" || new URL(request.url).pathname !== confirmationPath || response.status !== 403) {
      return response;
    }

    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(securityHeaders)) {
      headers.set(name, value);
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
