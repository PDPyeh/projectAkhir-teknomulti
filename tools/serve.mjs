// Server kecil untuk pengembangan, tanpa paket tambahan.
//   node tools/serve.mjs        hanya dari komputer ini
//   node tools/serve.mjs --hp   bisa dibuka dari HP di Wi-Fi yang sama
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../game", import.meta.url));
let port = Number(process.env.PORT ?? 5180);
const PHONE = process.argv.includes("--hp");
const LOCAL = /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.\d/; // alamat jaringan rumah; VPN dan adaptor mati tidak ikut
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".glb": "model/gltf-binary", ".png": "image/png", ".txt": "text/plain; charset=utf-8",
};

const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, "http://localhost");
    const file = join(ROOT, decodeURIComponent(pathname), pathname.endsWith("/") ? "index.html" : "");
    if (!file.startsWith(ROOT + sep)) throw new Error("di luar folder game");
    const body = await readFile(file);
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    response.end(body);
  } catch {
    response.writeHead(404, { "content-type": TYPES[".txt"] });
    response.end("Tidak ada");
  }
});
const listen = () => server.listen(port, PHONE ? "0.0.0.0" : "127.0.0.1");

server.on("listening", () => {
  console.log(`Nyala: http://localhost:${port}`);
  if (!PHONE) return;
  const addresses = Object.values(networkInterfaces()).flat().map(({ address }) => address).filter((address) => LOCAL.test(address));
  for (const address of addresses) console.log(`Dari HP: http://${address}:${port}`);
  if (!addresses.length) console.log("Laptop ini belum tersambung ke Wi-Fi atau hotspot, jadi HP belum bisa membukanya.");
});
server.on("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.log(`Port ${port} sudah dipakai, coba ${port + 1}.`);
  port++;
  listen();
});
listen();
