// Passphrase gate for the whole site, checked on the server like the other
// projects.tanmoybh.com apps.
//
// The passphrase never ships to the browser: it lives in the Pages secret
// ACCESS_PASSPHRASE (set from the GitHub secret BOBIA_PASSPHRASE by the
// deploy workflow). A correct passphrase sets an HttpOnly cookie holding an
// HMAC of a fixed message keyed by the passphrase, so changing the passphrase
// signs everyone out.
//
// The photos are also encrypted with the same passphrase (scripts/encrypt-photos.mjs).
// The lock screen hands what Joy typed to the game through sessionStorage, so
// she types it once and the game unlocks the photos by itself.
//
// Works both on the pages.dev host and behind the projects hub, which proxies
// projects.tanmoybh.com/bobia/* here. All links and form actions are relative
// and cookies carry no Path, so the browser scopes them to /bobia on the hub.

const COOKIE = "bobia_access";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const enc = new TextEncoder();

// Files the lock screen and "Add to Home Screen" need before anyone is in.
const PUBLIC = /^\/(icons\/[\w.-]+\.(png|svg)|manifest\.webmanifest|robots\.txt)$/;

async function tokenFor(passphrase) {
  const key = await crypto.subtle.importKey("raw", enc.encode(passphrase), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("bobia:access:v1"));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameString(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

function redirectHome(request, extra = {}) {
  // Absolute pages.dev URL; the hub rewrites it to /bobia/.
  return new Response(null, { status: 303, headers: { Location: new URL("/", request.url).toString(), ...privateHeaders, ...extra } });
}

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  const passphrase = env.ACCESS_PASSPHRASE;
  if (!passphrase) {
    return new Response("Access is not configured yet: set the ACCESS_PASSPHRASE secret.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", ...privateHeaders } });
  }
  const expected = await tokenFor(passphrase);

  if (PUBLIC.test(url.pathname)) return next();

  if (url.pathname === "/__logout") {
    return redirectHome(request, { "Set-Cookie": `${COOKIE}=; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
  }

  if (url.pathname === "/__auth") {
    if (request.method !== "POST") return redirectHome(request);
    let given = "";
    try {
      const form = await request.formData();
      given = String(form.get("passphrase") || "").trim();
    } catch { /* fall through as wrong */ }
    if (given && sameString(await tokenFor(given), expected)) {
      return redirectHome(request, { "Set-Cookie": `${COOKIE}=${expected}; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax` });
    }
    await new Promise((r) => setTimeout(r, 700)); // slow down guessing
    return lockScreen(true);
  }

  if (sameString(readCookie(request, COOKIE), expected)) {
    const res = await next();
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(privateHeaders)) out.headers.set(k, v);
    return out;
  }
  return lockScreen(false);
}

function lockScreen(wrong) {
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#1f86c7">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Joy's Island">
<title>Joy's Island</title>
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<style>
:root{--ink:#3B2414;--muted:#7A5A3C;--card:#FBEBC8;--field:#fff;--accent:#E84A7F;--err:#B3122E;
  --font:"Baloo 2",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;color:var(--ink);font:16px/1.45 var(--font);-webkit-font-smoothing:antialiased;
  background:linear-gradient(#7fd3f7,#1f86c7);padding:24px max(16px,env(safe-area-inset-right)) 24px max(16px,env(safe-area-inset-left))}
.card{width:100%;max-width:360px;background:var(--card);border:3px solid var(--ink);border-radius:22px;padding:28px 24px;display:flex;flex-direction:column;gap:14px;text-align:center;box-shadow:0 6px 0 var(--ink)}
.icon{width:72px;height:72px;margin:0 auto;border-radius:18px}
h1{margin:0;font-size:26px;font-weight:800;letter-spacing:-.01em}
p{margin:0;color:var(--muted)}
form{display:flex;flex-direction:column;gap:10px;margin-top:4px}
input{font:inherit;font-size:18px;padding:12px 14px;border-radius:14px;border:3px solid var(--ink);background:var(--field);color:var(--ink);outline:none;text-align:center}
input:focus{box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 45%,transparent)}
button{font:inherit;font-size:18px;font-weight:800;padding:12px;border:3px solid var(--ink);border-radius:14px;background:var(--accent);color:#fff;cursor:pointer;box-shadow:0 4px 0 var(--ink)}
button:active{transform:translateY(3px);box-shadow:0 1px 0 var(--ink)}
button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.err{color:var(--err);font-size:15px;font-weight:600}
</style></head><body>
<main class="card">
  <img class="icon" src="icons/icon.svg" alt="">
  <h1>Joy's Island</h1>
  <p>Say the secret words to enter.</p>
  <form method="post" action="__auth" autocomplete="off" id="gate">
    <label for="passphrase" style="position:absolute;left:-9999px">Passphrase</label>
    <input id="passphrase" name="passphrase" type="password" placeholder="Passphrase" required autofocus autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"${wrong ? ' aria-describedby="err" aria-invalid="true"' : ""}>
    ${wrong ? '<p class="err" id="err" role="alert">That is not it. Check it and try again.</p>' : ""}
    <button type="submit">Enter the island</button>
  </form>
</main>
<script>
// The photos are encrypted with the same passphrase: hand it to the game for
// this tab only, so it unlocks them without asking again. The game deletes it.
document.getElementById("gate").addEventListener("submit", function () {
  try { sessionStorage.setItem("bobia-pass", document.getElementById("passphrase").value.trim()); } catch (e) {}
});
</script>
</body></html>`;
  return new Response(html, { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", ...privateHeaders } });
}
