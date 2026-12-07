// Runs the edge functions' Deno modules under Node's test runner.
//
// - `Deno.env.get` reads process.env, so a test sets a secret with
//   process.env.X = "…".
// - Remote imports (https://esm.sh/…, jsr:, npm:) resolve to an inert stub:
//   these tests exercise the pure parts (signatures, secret gates, copy,
//   routing); anything that would reach a network client is out of scope.
import { register } from "node:module";

globalThis.Deno = {
  env: { get: (k) => process.env[k] },
};

register("./remote-stub-hooks.mjs", import.meta.url);
