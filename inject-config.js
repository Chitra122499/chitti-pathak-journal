// Build script used by the host (Cloudflare Pages, or Netlify as a backup).
// 1. Reads secrets from environment variables (never stored in git)
// 2. Writes supabase-config.js
// 3. Copies only the site files into ./dist, which is what gets published
const fs   = require("fs");
const path = require("path");

// Tidy a pasted value: trim spaces/newlines and strip surrounding quotes
const clean = v => String(v || "").trim().replace(/^["']+|["']+$/g, "").trim();

const env = {};
for (const name of ["SUPABASE_URL", "SUPABASE_ANON", "ONESIGNAL_APP_ID", "ONESIGNAL_API_KEY", "PIN_CHITTI", "PIN_PATHAK"]) {
  env[name] = clean(process.env[name]);
}

// Each value must look right, otherwise the build stops and the last good version stays live.
const rules = {
  SUPABASE_URL:      [/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/, "should look like https://xxxx.supabase.co (paste it once, nothing else)"],
  SUPABASE_ANON:     [/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/,             "should be one long key starting with eyJ, with exactly two dots, no quotes, + signs or spaces"],
  ONESIGNAL_APP_ID:  [/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "should look like 050a183b-xxxx-xxxx-xxxx-xxxxxxxxxxxx"],
  ONESIGNAL_API_KEY: [/^os_v2_app_[a-z0-9]+$/,                   "should be one key starting with os_v2_app_, no quotes, + signs or spaces"]
};
const problems = [];
for (const [name, [pattern, hint]] of Object.entries(rules)) {
  if (!env[name])                     problems.push(`${name} is missing`);
  else if (!pattern.test(env[name]))  problems.push(`${name} looks wrong (${env[name].length} characters): ${hint}`);
}
for (const name of ["PIN_CHITTI", "PIN_PATHAK"]) {
  if (env[name] && !/^\d{4,6}$/.test(env[name])) problems.push(`${name} should be 4 to 6 digits`);
}
if (problems.length) {
  console.error("Build stopped. Fix these in Settings > Build > Build variables and secrets:\n - " + problems.join("\n - "));
  process.exit(1);
}
env.SUPABASE_URL = env.SUPABASE_URL.replace(/\/$/, "");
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
