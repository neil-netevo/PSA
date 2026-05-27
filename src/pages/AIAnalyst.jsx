import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import MessageBubble from "@/components/agents/MessageBubble";
import { Button } from "@/components/ui/button";
import { Send, Plus, Trash2, BrainCircuit } from "lucide-react";

const SUGGESTED_PROMPTS = [
  "How many open tickets are there and who are they assigned to?",
  "Show me all overdue invoices with their totals",
  "Which clients have the most tickets this month?",
  "Summarise our recurring revenue by client",
  "What are the most common ticket types?",
  "Show me quotes sent in the last 30 days and their status",
  "Which products are low on stock?",
  "Give me a revenue summary for this month vs last month",
];

export default function AIAnalyst() {
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!activeConvId) return;
    const unsub = base44.agents.subscribeToConversation(activeConvId, (data) => {
      setMessages(data.messages || []);
    });
    return () => unsub();
  }, [activeConvId]);

  const loadConversations = async () => {
    try {
      const convs = await base44.agents.listConversations({ agent_name: "data_analyst" });
      setConversations(convs || []);
    } catch {}
    setLoadingConvs(false);
  };

  const newConversation = async () => {
    const conv = await base44.agents.createConversation({
      agent_name: "data_analyst",
      metadata: { name: `Analysis ${new Date().toLocaleDateString("en-GB")} ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` },
    });
    setConversations(prev => [conv, ...prev]);
    setActiveConvId(conv.id);
    setMessages([]);
  };

  const openConversation = async (conv) => {
    setActiveConvId(conv.id);
    const full = await base44.agents.getConversation(conv.id);
    setMessages(full.messages || []);
  };

  const deleteConversation = async (e, convId) => {
    e.stopPropagation();
    try {
      await base44.agents.updateConversation(convId, { metadata: { deleted: true } });
      setConversations(prev => prev.filter(c => c.id !== convId));
      if (activeConvId === convId) { setActiveConvId(null); setMessages([]); }
    } catch {}
  };

  const sendMessage = async (text) => {
    const msg = (text || input).trim();
    if (!msg || loading) return;
    setInput("");

    let convId = activeConvId;
    if (!convId) {
      const conv = await base44.agents.createConversation({
        agent_name: "data_analyst",
        metadata: { name: msg.slice(0, 50) },
      });
      setConversations(prev => [conv, ...prev]);
      setActiveConvId(conv.id);
      convId = conv.id;
    }

    setLoading(true);
    const conv = await base44.agents.getConversation(convId);
    await base44.agents.addMessage(conv, { role: "user", content: msg });
    setLoading(false);
    loadConversations();
  };

  const activeConv = conversations.find(c => c.id === activeConvId);
  const visibleConvs = conversations.filter(c => !c.metadata?.deleted);

  return (
    <div className="flex h-full bg-background">
      {/* Sidebar */}
      <div className="w-56 flex-shrink-0 border-r border-border flex flex-col bg-card">
        <div className="p-3 border-b border-border">
          <div className="flex items-center gap-2 mb-3">
            <BrainCircuit className="h-5 w-5 text-primary" />
            <span className="font-semibold text-sm text-foreground">AI Analyst</span>
          </div>
          <Button size="sm" className="w-full" onClick={newConversation}>
            <Plus className="h-3.5 w-3.5" /> New Analysis
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingConvs ? (
            <p className="text-xs text-muted-foreground px-2 py-1">Loading...</p>
          ) : visibleConvs.length === 0 ? (
            <p className="text-xs text-muted-foreground px-2 py-2">No conversations yet</p>
          ) : visibleConvs.map(conv => (
            <div
              key={conv.id}
              onClick={() => openConversation(conv)}
              className={`group flex items-center gap-1 px-2 py-1.5 rounded-lg cursor-pointer text-xs transition-colors ${activeConvId === conv.id ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted text-foreground"}`}
            >
              <span className="flex-1 truncate">{conv.metadata?.name || "Untitled"}</span>
              <button
                onClick={(e) => deleteConversation(e, conv.id)}
                className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="border-b border-border px-6 py-3 bg-card flex items-center gap-3">
          <BrainCircuit className="h-5 w-5 text-primary" />
          <div>
            <h1 className="font-semibold text-sm text-foreground">
              {activeConv ? (activeConv.metadata?.name || "Analysis") : "AI Data Analyst"}
            </h1>
            <p className="text-xs text-muted-foreground">Ask questions about your business data or request reports</p>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {messages.length === 0 && (
            <div className="max-w-2xl mx-auto">
              <div className="text-center mb-8 mt-4">
                <BrainCircuit className="h-12 w-12 text-primary/30 mx-auto mb-3" />
                <h2 className="text-lg font-semibold text-foreground mb-1">What would you like to analyse?</h2>
                <p className="text-sm text-muted-foreground">Ask anything about your tickets, clients, invoices, assets, and more.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SUGGESTED_PROMPTS.map((p, i) => (
                  <button
                    key={i}
                    onClick={() => sendMessage(p)}
                    className="text-left text-xs px-3 py-2.5 rounded-lg border border-border bg-card hover:bg-muted hover:border-primary/30 transition-colors text-foreground leading-snug"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((msg, i) => (
            <MessageBubble key={i} message={msg} />
          ))}
          {loading && (
            <div className="flex gap-3">
              <div className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center mt-0.5">
                <div className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-pulse" />
              </div>
              <div className="bg-card border border-border rounded-2xl px-4 py-2.5">
                <div className="flex gap-1 items-center h-5">
                  <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "0ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "150ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" style={{ animationDelay: "300ms" }} />
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="border-t border-border px-6 py-4 bg-card">
          <div className="flex gap-2 max-w-4xl">
            <textarea
              className="flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[42px] max-h-32"
              placeholder="Ask a question or request a report..."
              rows={1}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
              }}
            />
            <Button onClick={() => sendMessage()} disabled={!input.trim() || loading} size="icon">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}