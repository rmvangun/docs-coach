import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
http.createServer(async (req, res) => {
  const file = req.url === "/" ? "host.html" : req.url.slice(1);
  try {
    const body = await fs.readFile(path.join(dist, path.basename(file)));
    res.setHeader("content-type", "text/html");
    res.end(body);
  } catch { res.statusCode = 404; res.end("not found"); }
}).listen(8791, "127.0.0.1", () => console.log("http://127.0.0.1:8791/"));
