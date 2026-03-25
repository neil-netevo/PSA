import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

// MeshCentral WebSocket authentication helper
// MeshCentral sends a challenge first, then we respond with login
async function meshLogin(ws, username, password) {
  return new Promise((resolve, reject) => {
    ws.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }

      if (msg.action === "serverinfo") {
        // Server ready — send login
        ws.send(JSON.stringify({ action: "login", username, password }));
      } else if (msg.action === "login") {
        if (msg.result === "Fail" || msg.result === "fail") {
          reject(new Error("Invalid MeshCentral credentials"));
        } else {
          resolve();
        }
      } else if (msg.currentDomain !== undefined || msg.meshes !== undefined) {
        // Some MeshCentral versions confirm login via other message types
        resolve();
      }
    };
  });
}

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

    const result = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error("Connection timed out after 15s"));
      }, 15000);

      let ws;
      try {
        ws = new WebSocket(wsUrl);
      } catch (e) {
        clearTimeout(timeout);
        reject(e);
        return;
      }

      let loggedIn = false;
      let nodesReceived = false;

      ws.onopen = () => {
        // Wait — MeshCentral sends serverinfo first, we respond after
      };

      ws.onmessage = (evt) => {
        let msg;
        try { msg = JSON.parse(evt.data); } catch { return; }

        // Step 1: Server info — now we can send login
        if (msg.action === "serverinfo" && !loggedIn) {
          ws.send(JSON.stringify({ action: "login", username, password }));
          return;
        }

        // Step 2: Login response
        if (msg.action === "login") {
          if (msg.result === "Fail" || msg.result === "fail") {
            clearTimeout(timeout); ws.close();
            reject(new Error("Invalid MeshCentral credentials"));
            return;
          }
          loggedIn = true;
          // Request nodes
          ws.send(JSON.stringify({ action: "meshes" }));
          return;
        }

        // Some versions confirm login differently — if we see user/domain info
        if (!loggedIn && (msg.userid || msg.currentDomain !== undefined)) {
          loggedIn = true;
          ws.send(JSON.stringify({ action: "meshes" }));
          return;
        }

        // Step 3: Meshes list — now request nodes
        if (msg.action === "meshes") {
          ws.send(JSON.stringify({ action: "nodes" }));
          return;
        }

        // Step 4: Nodes
        if (msg.action === "nodes" && !nodesReceived) {
          nodesReceived = true;
          const allNodes = [];
          const meshNodes = msg.nodes || {};
          Object.values(meshNodes).forEach(group => {
            Object.values(group).forEach(node => {
              allNodes.push({
                meshcentral_id: node._id,
                name: node.name,
                ip_address: node.ip || (node.raddr ? node.raddr.split(":")[0] : null),
                os: node.osdesc || node.ostype,
                status: node.conn ? "Online" : "Offline",
                cpu_usage: node.cpu,
                ram_usage: node.mem,
                last_seen: node.lastconnect ? new Date(node.lastconnect * 1000).toISOString() : null,
              });
            });
          });

          clearTimeout(timeout); ws.close();

          if (action === "getnodebyid" && nodeId) {
            const found = allNodes.find(n => n.meshcentral_id === nodeId || n.meshcentral_id?.includes(nodeId));
            resolve({ node: found || null, nodes: allNodes });
          } else {
            resolve({ nodes: allNodes });
          }
        }
      };

      ws.onerror = (err) => {
        clearTimeout(timeout);
        reject(new Error("WebSocket connection failed. Check server URL and that WebSockets are enabled."));
      };

      ws.onclose = (evt) => {
        if (!loggedIn && !nodesReceived) {
          clearTimeout(timeout);
          reject(new Error(`Connection closed (code: ${evt.code}). Check MeshCentral server URL.`));
        }
      };
    });

    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});