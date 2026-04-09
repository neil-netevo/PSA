import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const reqClone = req.clone();
  const { url } = await req.json();

  const base44 = createClientFromRequest(reqClone);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!url) return Response.json({ error: "URL required" }, { status: 400 });

  const start = Date.now();
  let reachable = false;
  let status_code = null;
  let error = null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url, {
      method: "HEAD",
      signal: controller.signal,
      redirect: "follow",
    });
    status_code = res.status;
    reachable = res.status < 500;
  } catch (e) {
    error = e.message || "Connection failed";
    reachable = false;
  } finally {
    clearTimeout(timeout);
  }

  const latency_ms = Date.now() - start;
  return Response.json({ reachable, latency_ms, status_code, error });
});