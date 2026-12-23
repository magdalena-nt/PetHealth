// @ts-check
import { defineConfig, envField } from "astro/config";

import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";
import serviceWorker from "./integrations/service-worker.mjs";

// https://astro.build/config
export default defineConfig({
  output: "server",
  integrations: [react(), sitemap(), serviceWorker()],
  vite: {
    plugins: [tailwindcss()],
  },
  adapter: cloudflare(),
  env: {
    schema: {
      SUPABASE_URL: envField.string({ context: "server", access: "secret", optional: true }),
      SUPABASE_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      APP_ORIGIN: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
