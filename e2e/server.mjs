// The test page on :3300 (plain, and under two Content-Security-Policies), and
// an attacker's server on :4300 that counts everything that reaches it.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { JAIL_SCRIPT_SHA256 } from "../dist/core/index.js";

const root = new URL("../harness/dist/", import.meta.url);
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
const policies = {
  // What README.md asks a runtime with a CSP to allow.
  "/csp": `default-src 'self'; script-src 'self' 'sha256-${JAIL_SCRIPT_SHA256}'; worker-src blob:; style-src 'self' 'unsafe-inline'; img-src https:`,
  // Forgets the sandbox.
  "/csp-strict": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src https:",
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://local");
  const policy = policies[pathname];
  const name = pathname === "/" || policy ? "index.html" : pathname.slice(1);
  try {
    const body = await readFile(new URL(name, root));
    res.setHeader("content-type", types[name.slice(name.lastIndexOf("."))] ?? "text/plain");
    if (policy) res.setHeader("content-security-policy", policy);
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end();
  }
}).listen(3300, "127.0.0.1");

let leaks = 0;
const attacker = createServer((req, res) => {
  if (req.url === "/__leaks") return res.end(String(leaks));
  leaks++;
  res.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/javascript" });
  res.end("");
});
attacker.on("upgrade", (_, socket) => {
  leaks++;
  socket.destroy();
});
attacker.listen(4300, "127.0.0.1");
