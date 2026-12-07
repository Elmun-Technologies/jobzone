const STUB =
  "data:text/javascript," +
  encodeURIComponent(
    "export function createClient() { throw new Error('network client stubbed in tests'); }\n" +
      "export class SupabaseClient {}\n" +
      "export const crypto = globalThis.crypto;\n",
  );

export async function resolve(specifier, context, next) {
  if (/^(https?:|jsr:|npm:)/.test(specifier)) {
    return { url: STUB, shortCircuit: true };
  }
  return next(specifier, context);
}
