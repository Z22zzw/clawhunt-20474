const baseUrl = process.env.SERVICE_BASE_URL || "http://127.0.0.1:8787";

const res = await fetch(`${baseUrl}/api/reset`, { method: "POST" });
if (!res.ok) {
  console.error(`Fixture reset failed: HTTP ${res.status}`);
  process.exit(1);
}
const payload = await res.json();
console.log("Fixture reset ok:", JSON.stringify(payload));
