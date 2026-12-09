#!/usr/bin/env node
// Create the first owner account for JM Knowledge Hub.
//
// This is a server-side/admin script. It uses SUPABASE_SERVICE_ROLE_KEY from
// your environment and must never be shipped to the browser.
//
// Usage (PowerShell):
//   $env:SUPABASE_URL="https://xxxx.supabase.co"
//   $env:SUPABASE_SERVICE_ROLE_KEY="eyJ..."
//   node scripts/create_admin.mjs
//
// The default owner is pepsimanps4@gmail.com. The password is typed locally
// and is never written to disk. Change it from the Supabase dashboard if needed.

import { createInterface } from "node:readline/promises";
import process from "node:process";

const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!url || !serviceKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment first.");
  process.exit(1);
}

function askHidden(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    let value = "";
    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    const onData = (chunk) => {
      const ch = chunk.toString();
      if (ch === "\r" || ch === "\n") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        process.stdout.write("\n");
        process.exit(1);
      } else if (ch === "\u007f" || ch === "\b") {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const email = ((await rl.question("Owner email [pepsimanps4@gmail.com]: ")).trim() || "pepsimanps4@gmail.com").toLowerCase();
rl.close();

const password = await askHidden("Owner password (min. 12 characters): ");
const confirm = await askHidden("Repeat password: ");

if (password.length < 12) {
  console.error("Password must be at least 12 characters.");
  process.exit(1);
}
if (password !== confirm) {
  console.error("Passwords do not match.");
  process.exit(1);
}

async function api(path, options = {}) {
  const res = await fetch(url + path, {
    ...options,
    headers: {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const message = body && (body.msg || body.error_description || body.message || body.error) || text || res.status;
    throw new Error("Supabase error: " + message);
  }
  return body;
}

console.log("Creating/confirming Auth user " + email + " ...");
let user;
try {
  user = await api("/auth/v1/admin/users", {
    method: "POST",
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Admin" },
    }),
  });
} catch (error) {
  if (String(error.message).toLowerCase().includes("already")) {
    console.log("User already exists. Fetching the existing account ...");
    const list = await api("/auth/v1/admin/users?per_page=200");
    const users = Array.isArray(list?.users) ? list.users : (Array.isArray(list) ? list : []);
    user = users.find((u) => String(u.email || "").toLowerCase() === email);
    if (!user) throw error;
    await api("/auth/v1/admin/users/" + user.id, {
      method: "PUT",
      body: JSON.stringify({ password, email_confirm: true, user_metadata: { full_name: "Admin" } }),
    });
  } else {
    throw error;
  }
}

if (!user || !user.id) throw new Error("Could not determine the Auth user id.");

console.log("Setting profile role owner/approved ...");
const existing = await api("/rest/v1/profiles?email=eq." + encodeURIComponent(email) + "&select=id,role,status");
if (Array.isArray(existing) && existing.length) {
  await api("/rest/v1/profiles?id=eq." + encodeURIComponent(user.id), {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ role: "owner", status: "approved", active: true }),
  });
} else {
  await api("/rest/v1/profiles", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      id: user.id,
      email,
      role: "owner",
      status: "approved",
      active: true,
      display_name: "Admin",
    }),
  });
}

console.log("");
console.log("Owner account ready:");
console.log("  email    : " + email);
console.log("  password : (the one you just typed)");
console.log("Log in at the Knowledge Hub. Keep this password private.");
