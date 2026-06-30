import { useState } from "react";
import { Sparkles, Send, RefreshCw, Monitor, AlertTriangle, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import ReactMarkdown from "react-markdown";

const QUICK_PROMPTS = [
  "Summarise the health of all devices and identify any issues",
  "Which devices have the highest CPU or RAM usage?",
  "Are there any offline devices I should be concerned about?",
  "What patch management actions should I prioritise?",
  "Identify which tenants have the most issues",
];

export default function RMMAIAssistant({ devices, tenants }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedDevice, setSelectedDevice] = useState("all");

  const isOnline = (d) => d.last_access && (Date.now() - new Date(d.last_access).getTime()) < 24 * 60 * 60 * 1000;
  const onlineCount = devices.filter(isOnline).length;
  const highCpu = devices.filter(d => (d.cpu_usage || d.info?.CpuUsage) > 80);
  const highRam = devices.filter(d => (d.ram_usage || d.info?.RamUsage) > 85);

  const buildContext = () => {
    const target = selectedDevice === "all" ? devices : devices.filter(d => String(d.id) === selectedDevice);
    const summary = target.map(d => ({
      name: d.device_name,
      tenant: d.tenant_name,
      online: isOnline(d),
      last_access: d.last_access,
      os: d.operating_system || d.info?.OperatingSystem || d.platform,
      cpu: d.cpu_usage ?? d.info?.CpuUsage,
      ram: d.ram_usage ?? d.info?.RamUsage,
      ip: d.ip_address_internal || d.info?.IpAddresses?.[0],
      disks: d.info?.Disks?.map(disk => ({ drive: disk.Drive, used: disk.UsedPercent })),
    }));
    return JSON.stringify({
      total_devices: target.length,
      online: target.filter(isOnline).length,
      offline: target.filter(d => !isOnline(d)).length,
      high_cpu_devices: highCpu.map(d => d.device_name),
      high_ram_devices: highRam.map(d => d.device_name),
      offline_devices: target.filter(d => !isOnline(d)).map(d => d.device_name),
      tenants: tenants.length,
      devices: summary,
    }, null, 2);
  };

  const sendMessage = async (text) => {
    const userMsg = text || input.trim();
    if (!userMsg || loading) return;
    setInput("");
    const newMessages = [...messages, { role: "user", content: userMsg }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const context = buildContext();
      const prompt = `You are an expert RMM (Remote Monitoring & Management) AI assistant for an MSP. You have access to real NetLock RMM data.

LIVE NETLOCK RMM DATA:
${context}

USER QUESTION: ${userMsg}

Provide a clear, actionable response. Use markdown formatting. Focus on practical recommendations. If you identify issues, be specific about device names and what actions to take.`;

      const response = await base44.integrations.Core.InvokeLLM({
        prompt,
        model: "claude_sonnet_4_6",
      });

      setMessages([...newMessages, { role: "assistant", content: response }]);
    } catch (e) {
      setMessages([...newMessages, { role: "assistant", content: `Error: ${e.message || "AI request failed"}` }]);
    }
    setLoading(false);
  };

  const clear = () => setMessages([]);

  return (
    <div className="flex flex-col h-full max-h-[calc(100vh-96px)]">
      {/* Header */}
      <div className="p-4 border-b border-border bg-card flex-shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-purple-500 to-blue-600 flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">AI RMM Assistant</h3>
            <p className="text-xs text-muted-foreground">Powered by Claude · Analysing {devices.length} devices live</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select className="border border-input bg-background text-xs rounded-md px-2 py-1.5" value={selectedDevice} onChange={e => setSelectedDevice(e.target.value)}>
            <option value="all">All Devices</option>
            {devices.map(d => <option key={d.id} value={String(d.id)}>{d.device_name}</option>)}
          </select>
          {messages.length > 0 && (
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clear}>Clear</Button>
          )}
        </div>
      </div>

      {/* Live stats banner */}
      <div className="px-4 py-2 bg-muted/40 border-b border-border flex gap-4 text-xs text-muted-foreground flex-shrink-0 flex-wrap">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-green-500" />{onlineCount} online</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-300" />{devices.length - onlineCount} offline</span>
        {highCpu.length > 0 && <span className="text-amber-600 flex items-center gap-1"><AlertTriangle className="h-3 w-3" />{highCpu.length} high CPU</span>}
        {highRam.length > 0 && <span className="text-amber-600 flex items-center gap-1"><AlertTriangle className="h-3 w-3" />{highRam.length} high RAM</span>}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="space-y-4">
            <div className="text-center py-8">
              <Sparkles className="h-12 w-12 mx-auto mb-3 text-purple-400 opacity-50" />
              <p className="text-sm font-medium">Ask me anything about your RMM environment</p>
              <p className="text-xs text-muted-foreground mt-1">I have live access to all your NetLock device data</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUICK_PROMPTS.map((p, i) => (
                <button key={i} onClick={() => sendMessage(p)}
                  className="text-left border border-border rounded-xl p-3 hover:bg-muted/50 hover:border-purple-300 transition-colors text-sm text-muted-foreground">
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {m.role === "assistant" && (
              <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-purple-500 to-blue-600 flex items-center justify-center mr-2 flex-shrink-0 mt-0.5">
                <Sparkles className="h-3.5 w-3.5 text-white" />
              </div>
            )}
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
              m.role === "user"
                ? "bg-blue-600 text-white"
                : "bg-card border border-border text-foreground"
            }`}>
              {m.role === "user" ? (
                <p>{m.content}</p>
              ) : (
                <ReactMarkdown className="prose prose-sm dark:prose-invert max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                  {m.content}
                </ReactMarkdown>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-purple-500 to-blue-600 flex items-center justify-center mr-2 flex-shrink-0">
              <Sparkles className="h-3.5 w-3.5 text-white" />
            </div>
            <div className="bg-card border border-border rounded-2xl px-4 py-3 flex items-center gap-2 text-sm text-muted-foreground">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Analysing your RMM data...
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-4 border-t border-border bg-card flex-shrink-0">
        <div className="flex gap-2">
          <input
            className="flex-1 border border-input bg-background rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="Ask about devices, alerts, performance, recommendations..."
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && !e.shiftKey && sendMessage()}
            disabled={loading}
          />
          <Button className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-4" onClick={() => sendMessage()} disabled={!input.trim() || loading}>
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2 text-center">Uses Claude Sonnet · consumes AI credits</p>
      </div>
    </div>
  );
}