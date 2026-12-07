// Captures one app route from the Flutter web build on 127.0.0.1:8081,
// signed in against the test backend. node capture.cjs <route> <out.png>
// Env: W, H (viewport), DPR, LOC (uz|ru|en), ROLE (job_seeker|employer).
const { chromium } = require("playwright");
(async () => {
  const [route, out] = process.argv.slice(2);
  const W = +(process.env.W || 360), H = +(process.env.H || 640), DPR = +(process.env.DPR || 3);
  const locale = process.env.LOC || "uz", role = process.env.ROLE || "job_seeker";
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const uid = "11111111-1111-4111-8111-111111111111";
  const tag = role === "employer" ? "employer" : "seeker";
  const jwt = b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ sub: uid, exp: 2000000000, role: "authenticated", aud: "authenticated", email: "test@example.com" }) + ".fakejwt" + tag;
  const user = { id: uid, aud: "authenticated", role: "authenticated", email: "test@example.com", app_metadata: { provider: "email" }, user_metadata: { full_name: "Aziz Karimov" }, created_at: "2026-01-01T00:00:00Z" };
  const session = { access_token: jwt, token_type: "bearer", expires_in: 3600, expires_at: 2000000000, refresh_token: "r", user };
  await p.addInitScript(([s, role, locale]) => {
    if (localStorage.getItem("__seeded")) return; localStorage.setItem("__seeded", "1");
    localStorage.setItem("sb-localhost-auth-token", s);
    const f = { pref_locale: locale, pref_language_chosen: true, pref_onboarding_complete: true, pref_profile_setup_complete: true, pref_user_role: role, pref_user_role_chosen: true, pref_home_point: "11111111-1111-4111-8111-111111111111|41.3111,69.2797" };
    for (const [k, v] of Object.entries(f)) localStorage.setItem("flutter." + k, JSON.stringify(v));
  }, [JSON.stringify(session), role, locale]);
  await p.route(/gstatic\.com\/firebasejs/, r => r.fulfill({ status: 200, contentType: "application/javascript", body: "export function initializeApp(){throw new Error('stub')}; export function getApps(){return []}; export function getApp(){throw new Error('stub')}; export function registerVersion(){}; export const SDK_VERSION='0';" }));
  await p.goto("http://127.0.0.1:8081/?keep=flutter#" + route, { waitUntil: "load" });
  await p.waitForTimeout(+(process.env.WAIT || 9000));
  if (process.env.WHEEL) { await p.mouse.move(W / 2, H / 2); await p.mouse.wheel(0, +process.env.WHEEL); await p.waitForTimeout(1200); }
  await p.screenshot({ path: out, type: out.endsWith(".jpg") ? "jpeg" : "png", ...(out.endsWith(".jpg") ? { quality: 92 } : {}) });
  console.log(p.url());
  await b.close();
})();
