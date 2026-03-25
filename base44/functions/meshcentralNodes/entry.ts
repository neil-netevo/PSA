import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { action, nodeId } = await req.json();

    // Load MeshCentral config from AppSettings
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ category: "meshcentral" });
    const map = {};
    settings.forEach(s => { map[s.key] = s.value; });

    const serverUrl = map["meshcentral_server_url"]?.replace(/\/$/, "");
    const username = map["meshcentral_username"];
    const password = map["meshcentral_password"];

    if (!serverUrl || !username || !password) {
      return Response.json({ error: "MeshCentral not configured. Please set server URL, username, and password in Settings." }, { status: 400 });
    }

    const wsUrl = serverUrl.replace(/^https?/, "wss") + "/control.ashx";

    // Connect and authenticate via WebSocket
    const result = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Connection timed out")), 15000);
      let ws;

      try {
        ws = new WebSocket(wsUrl);
      } catch (e) {
        clearTimeout(timeout);
        reject(e);
        return;
      }

      let authenticated = false;
      let nodes = [];

      ws.onopen = () => {
        // MeshCentral expects login on open
        ws.send(JSON.stringify({ action: "login", username, password, keepalive: 0 }));
      };

      ws.onmessage = (evt) => {
        let msg;
        try { msg = JSON.parse(evt.data); } catch { return; }

        if (msg.action === "serverinfo") {
          // Logged in successfully — request nodes
          authenticated = true;
          if (action === "getnodes") {
            ws.send(JSON.stringify({ action: "meshes" }));
          } else if (action === "getnodebyid" && nodeId) {
            ws.send(JSON.stringify({ action: "nodes", meshid: "*" }));
          }
        }

        if (msg.action === "meshes") {
          // Request all nodes from all meshes
          const meshids = Object.keys(msg.meshes || {});
          if (meshids.length === 0) { clearTimeout(timeout); ws.close(); resolve({ nodes: [] }); return; }
          ws.send(JSON.stringify({ action: "nodes" }));
        }

        if (msg.action === "nodes") {
          const allNodes = [];
          const meshNodes = msg.nodes || {};
          Object.values(meshNodes).forEach(group => {
            Object.values(group).forEach(node => {
              allNodes.push({
                meshcentral_id: node._id,
                name: node.name,
                ip_address: node.ip || node.raddr?.split(":")[0],
                os: node.osdesc || node.ostype,
                status: node.conn ? "Online" : "Offline",
                cpu_usage: node.cpu,
                ram_usage: node.mem,
                last_seen: node.lastconnect ? new Date(node.lastconnect * 1000).toISOString() : null,
              });
            });
          });

          if (action === "getnodebyid" && nodeId) {
            const found = allNodes.find(n => n.meshcentral_id === nodeId || n.meshcentral_id?.includes(nodeId));
            clearTimeout(timeout); ws.close(); resolve({ node: found || null, nodes: allNodes });
          } else {
            clearTimeout(timeout); ws.close(); resolve({ nodes: allNodes });
          }
        }

        if (msg.action === "login" && msg.result === "Fail") {
          clearTimeout(timeout); ws.close(); reject(new Error("Invalid MeshCentral credentials"));
        }
      };

      ws.onerror = (err) => {
        clearTimeout(timeout);
        reject(new Error("WebSocket error: " + (err.message || "connection failed")));
      };

      ws.onclose = (evt) => {
        if (!authenticated) {
          clearTimeout(timeout);
          reject(new Error("Connection closed before authentication"));
        }
      };
    });

    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});