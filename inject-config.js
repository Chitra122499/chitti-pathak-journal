// Build script used by the host (Cloudflare Pages, or Netlify as a backup).
// 1. Reads secrets from environment variables (never stored in git)
// 2. Writes supabase-config.js
// 3. Copies only the site files into ./dist, which is what gets published
const fs   = require("fs");
const path = require("path");

const required = ["SUPABASE_URL", "SUPABASE_ANON", "ONESIGNAL_APP_ID", "ONESIGNAL_API_KEY"];
const missing  = required.filter(name => !process.env[name]);
if (missing.length) {
  // Fail the build so a broken site is never published; the last good version stays live.
  console.error("Missing environment variables: " + missing.join(", "));
  process.exit(1);
}

const env = process.env;
const js  = s => JSON.stringify(String(s));

const config =
`const SUPABASE_URL = ${js(env.SUPABASE_URL)};
const SUPABASE_ANON = ${js(env.SUPABASE_ANON)};
const USER_CREDENTIALS = { Chitti: ${js(env.PIN_CHITTI || "1234")}, Pathak: ${js(env.PIN_PATHAK || "5678")} };
const ONESIGNAL_APP_ID = ${js(env.ONESIGNAL_APP_ID)};
const ONESIGNAL_API_KEY = ${js(env.ONESIGNAL_API_KEY)};
`;

const out = path.join(__dirname, "dist");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const siteFiles = ["index.html", "app.js", "styles.css", "OneSignalSDKWorker.js", "sw.js"];
for (const file of siteFiles) {
  fs.copyFileSync(path.join(__dirname, file), path.join(out, file));
}
fs.writeFileSync(path.join(out, "supabase-config.js"), config);

console.log("Build OK: " + siteFiles.concat("supabase-config.js").join(", ") + " -> dist/");
