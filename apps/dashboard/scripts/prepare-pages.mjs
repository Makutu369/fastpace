import { copyFile, cp, writeFile } from "node:fs/promises";

// Keep the Pages entry out of the original Workers asset directory.
await cp("build/client", "build/pages", { recursive: true });
await copyFile("build/pages-worker/app.js", "build/pages/_worker.js");
await writeFile("build/pages/_routes.json", JSON.stringify({
  version: 1,
  include: ["/*"],
  exclude: ["/assets/*", "/favicon.svg", "/robots.txt"],
}));
