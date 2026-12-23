// @ts-check
import { randomUUID } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { URL, fileURLToPath } from "node:url";

const SOURCE = new URL("../src/service-worker/sw.js", import.meta.url);

// Named one by one, because the folder also holds files that are not served, such as _headers.
const STORED_FOLDERS = ["_astro", "icons"];

/**
 * Lists the URL paths of all files in a folder of the client output.
 * @param {string} clientDir
 * @param {string} folder
 */
async function listFiles(clientDir, folder) {
  const entries = await readdir(path.join(clientDir, folder), { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(clientDir, path.join(entry.parentPath, entry.name)))
    .map((file) => `/${file.replaceAll(path.sep, "/")}`);
}

/**
 * Writes sw.js once the names of the built files are known.
 * @returns {import("astro").AstroIntegration}
 */
export default function serviceWorker() {
  return {
    name: "service-worker",
    hooks: {
      // With a server build, `dir` is the folder of static files: dist/client.
      "astro:build:done": async ({ dir, logger }) => {
        const clientDir = fileURLToPath(dir);
        const lists = await Promise.all(STORED_FOLDERS.map((folder) => listFiles(clientDir, folder)));
        const build = { id: randomUUID(), assets: lists.flat().sort() };
        const source = await readFile(SOURCE, "utf8");
        await writeFile(path.join(clientDir, "sw.js"), `const BUILD = ${JSON.stringify(build)};\n\n${source}`);
        logger.info(`sw.js stores ${build.assets.length} files.`);
      },
    },
  };
}
