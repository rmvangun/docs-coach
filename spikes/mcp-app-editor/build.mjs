import { build } from "esbuild";
import fs from "node:fs/promises";

const client = await build({
  entryPoints: ["src/editor.ts"],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  minify: true,
  legalComments: "none",
});
const js = client.outputFiles[0].text.replaceAll("</script", "<\\/script");
const html = (await fs.readFile("src/editor.html", "utf-8")).replace("/*BUNDLE*/", () => js);
await fs.mkdir("dist", { recursive: true });
await fs.writeFile("dist/editor.html", html);

await build({
  entryPoints: ["server.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outfile: "dist/server.mjs",
  packages: "external",
});
const host = await build({
  entryPoints: ["harness/host.ts"], bundle: true, write: false, format: "esm",
  target: "es2022", minify: true, legalComments: "none",
});
const hostJs = host.outputFiles[0].text.replaceAll("</script", "<\\/script");
await fs.writeFile("dist/host.html", (await fs.readFile("harness/host.html", "utf-8")).replace("/*BUNDLE*/", () => hostJs));
console.log(`dist/editor.html ${html.length} bytes`);
