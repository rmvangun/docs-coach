import { build } from "esbuild";
import fs from "node:fs/promises";

const client = await build({
  entryPoints: ["src/editor.ts"], bundle: true, write: false, format: "esm",
  target: "es2022", minify: true, legalComments: "none",
});
const js = client.outputFiles[0].text.replaceAll("</script", "<\\/script");
const html = (await fs.readFile("src/editor.html", "utf-8")).replace("/*BUNDLE*/", () => js);
await fs.writeFile("plugin/server/editor.html", html);
console.log(`plugin/server/editor.html ${html.length} bytes`);
