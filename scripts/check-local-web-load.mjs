// Node 22+, no dependencies. Run only against an isolated local Next build.
// See docs/go-live-checklist.md. No external hosts, cookies or redirect following.
import { Agent, get } from "node:http";
import { performance } from "node:perf_hooks";

const port = Number(process.argv[2] ?? "3000");
if (
  process.argv.length > 3 ||
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535
) {
  console.error(
    "Usage: node scripts/check-local-web-load.mjs [port 1024-65535]",
  );
  process.exit(2);
}

const concurrency = 4;
const samples = 20;
const timeoutMs = 5000;
const budgetMs = 2000;
const routes = ["uz", "ru", "en"].flatMap((locale) =>
  ["/" + locale, "/" + locale + "/jobs"].map((path) => ({
    path,
    locale,
    times: [],
    errors: [],
  })),
);
const agent = new Agent({ keepAlive: true, maxSockets: concurrency });

async function visit({ path, locale }) {
  const start = performance.now();
  const response = await new Promise((resolve, reject) => {
    get(
      {
        host: "127.0.0.1",
        port,
        path,
        agent,
        headers: { Accept: "text/html" },
        signal: AbortSignal.timeout(timeoutMs),
      },
      resolve,
    ).on("error", reject);
  });
  let body = "";
  response.setEncoding("utf8");
  for await (const chunk of response) body += chunk;
  const elapsed = performance.now() - start;
  if (response.statusCode !== 200)
    throw new Error("HTTP " + response.statusCode);
  if (
    !response.headers["content-type"]?.includes("text/html") ||
    body.match(/<html\b[^>]*\slang="([^"]+)"/i)?.[1] !== locale ||
    !/yolla/i.test(body) ||
    body.includes('id="__next_error__"')
  ) {
    throw new Error("Expected localized Yolla HTML");
  }
  return elapsed;
}

async function run() {
  for (const route of routes) {
    try {
      await visit(route);
    } catch (error) {
      console.error("Warm-up failed", route.path, error.message);
      process.exitCode = 1;
      return;
    }
  }

  let next = 0;
  const total = samples * routes.length;
  async function worker() {
    while (next < total) {
      const route = routes[next++ % routes.length];
      try {
        route.times.push(await visit(route));
      } catch (error) {
        route.errors.push(error.message);
      }
    }
  }

  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, worker));
  const seconds = (performance.now() - start) / 1000;
  console.log(
    `${total} GETs at concurrency ${concurrency}, ${(total / seconds).toFixed(1)} requests/s`,
  );
  for (const { path, times, errors } of routes) {
    times.sort((a, b) => a - b);
    const p95 = times[Math.ceil(times.length * 0.95) - 1];
    const latency = p95 === undefined ? "n/a" : Math.ceil(p95) + "ms";
    console.log(`${path}: ${times.length}/${samples} OK, p95 ${latency}`);
    if (errors.length) console.error("First failure:", errors[0]);
    if (errors.length || p95 > budgetMs) process.exitCode = 1;
  }
  console.log(`Required per route: no errors and p95 <= ${budgetMs}ms`);
}

try {
  await run();
} finally {
  agent.destroy();
}
