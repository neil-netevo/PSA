import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, Copy, CheckCircle2, TestTube, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function CLISettings() {
  const [webhookUrl, setWebhookUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [testNumber, setTestNumber] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const appId = import.meta.env.VITE_BASE44_APP_ID;
    if (appId) {
      setWebhookUrl(`https://api.base44.com/api/apps/${appId}/functions/cliReceive`);
    } else {
      setWebhookUrl("Go to Dashboard → Code → Functions → incomingCall to copy the URL");
    }

    // Load enabled setting
    base44.entities.AppSetting.filter({ key: "cli_enabled" }).then(res => {
      if (res[0]) setEnabled(res[0].value !== "false");
    }).catch(() => {});
  }, []);

  const copyUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const saveEnabled = async (val) => {
    setSaving(true);
    setEnabled(val);
    const existing = await base44.entities.AppSetting.filter({ key: "cli_enabled" });
    if (existing[0]) {
      await base44.entities.AppSetting.update(existing[0].id, { value: String(val) });
    } else {
      await base44.entities.AppSetting.create({ key: "cli_enabled", value: String(val), category: "cli" });
    }
    setSaving(false);
  };

  const simulateCall = async () => {
    if (!testNumber.trim()) return;
    setTesting(true);
    setTestResult(null);
    try {
      await base44.functions.invoke("incomingCall", { action: "simulate", from: testNumber.trim() });
      setTestResult({ success: true, message: `Simulated call from ${testNumber} — check for the CLI popup!` });
    } catch (e) {
      setTestResult({ success: false, message: e.message || "Failed to simulate call" });
    }
    setTesting(false);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
        <Phone className="h-5 w-5 text-blue-500" /> CLI / Caller ID Settings
      </h2>

      {/* Enable / Disable */}
      <div className="bg-card border border-border rounded-xl p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Enable CLI Popup</p>
            <p className="text-xs text-muted-foreground mt-0.5">Show caller information when an incoming call is detected</p>
          </div>
          <button
            onClick={() => saveEnabled(!enabled)}
            disabled={saving}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${enabled ? "bg-blue-600" : "bg-muted"}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </div>
      </div>

      {/* HiHi Setup */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <p className="text-sm font-medium text-foreground">HiHi Configuration</p>
        <p className="text-xs text-muted-foreground">
          In HiHi, go to <strong>Events → Call Events</strong>, add a <strong>Call: Ringing</strong> event, leave the <strong>Program</strong> field blank, and paste the following into the <strong>Parameters</strong> field:
        </p>
        <div className="flex gap-2">
          <div className="flex-1 bg-muted rounded-lg px-3 py-2 text-xs font-mono text-foreground break-all select-all">
            {webhookUrl ? `${webhookUrl}?cli=%Call\\CallerContact\\Tel%` : "Loading..."}
          </div>
          <Button variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(`${webhookUrl}?cli=%Call\\CallerContact\\Tel%`); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="flex-shrink-0 gap-1.5">
            {copied ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied!" : "Copy"}
          </Button>
        </div>
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-xs text-amber-700 flex gap-2">
          <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div>
            <strong>Important:</strong> Leave the <strong>Program</strong> field blank in HiHi — this makes it open the URL as a browser window.
            HiHi will replace <code className="bg-amber-500/10 px-1 rounded">%Call\CallerContact\Tel%</code> with the actual caller number automatically.
            The browser window will open and <strong>close itself automatically</strong> — this is normal.
          </div>
        </div>
      </div>

      {/* How it works */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-2">
        <p className="text-sm font-medium text-foreground">How it works</p>
        <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside">
          <li>HiHi opens a browser window with the caller's number in the URL.</li>
          <li>The app matches the number against client phone fields (Business No., Mobile, Home No., Caller ID).</li>
          <li>A popup appears for all logged-in staff showing the client name, status, and recent open tickets.</li>
          <li>Staff can click to open the client or create a new ticket directly from the popup.</li>
        </ol>
      </div>

      {/* Test / Simulate */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <p className="text-sm font-medium text-foreground flex items-center gap-2">
          <TestTube className="h-4 w-4 text-purple-500" /> Test Incoming Call
        </p>
        <p className="text-xs text-muted-foreground">Simulate an incoming call to test the CLI popup with a specific number.</p>
        <div className="flex gap-2">
          <Input
            value={testNumber}
            onChange={e => setTestNumber(e.target.value)}
            placeholder="e.g. 01543123456"
            className="flex-1 text-sm"
            onKeyDown={e => e.key === "Enter" && simulateCall()}
          />
          <Button onClick={simulateCall} disabled={testing || !testNumber.trim()} className="bg-purple-600 hover:bg-purple-700 text-white">
            {testing ? "Sending..." : "Simulate"}
          </Button>
        </div>
        {testResult && (
          <div className={`text-xs rounded-lg px-3 py-2 flex items-center gap-2 ${testResult.success ? "bg-green-500/10 text-green-600 border border-green-500/20" : "bg-red-500/10 text-red-500 border border-red-500/20"}`}>
            {testResult.success ? <CheckCircle2 className="h-4 w-4" /> : null}
            {testResult.message}
          </div>
        )}
      </div>
    </div>
  );
}