import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Download, Loader2, CheckCircle, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function TargetFTPImportModal({ onClose, onImported }) {
  const [margin, setMargin] = useState(20);
  const [step, setStep] = useState("idle"); // idle | previewing | importing | done | error
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const handlePreview = async () => {
    setStep("previewing");
    setError("");
    try {
      const res = await base44.functions.invoke('importFromTargetFTP', { margin, previewOnly: true });
      setPreview(res.data);
      setStep("preview_done");
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to connect to FTP');
      setStep("error");
    }
  };

  const handleImport = async () => {
    setStep("importing");
    setError("");
    try {
      const res = await base44.functions.invoke('importFromTargetFTP', { margin, previewOnly: false });
      setResult(res.data);
      setStep("done");
      onImported();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Import failed');
      setStep("error");
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground">Import from Target Components</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-5 space-y-4">
          <div className="text-sm text-muted-foreground bg-muted/50 border border-border rounded-lg p-3">
            Downloads <span className="font-mono text-foreground">ClickIT_FeedCSV.csv</span> from Target Components FTP and imports all products. Existing products will not be affected.
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Margin % (applied to cost price to set sell price)</label>
            <div className="flex items-center gap-3">
              <Input
                type="number"
                value={margin}
                onChange={e => setMargin(parseFloat(e.target.value) || 0)}
                className="text-sm w-28"
                min="0"
                max="1000"
              />
              <span className="text-sm text-muted-foreground">
                e.g. cost £10 + {margin}% = sell £{(10 * (1 + margin / 100)).toFixed(2)}
              </span>
            </div>
          </div>

          {step === "idle" && (
            <Button onClick={handlePreview} className="w-full bg-blue-600 hover:bg-blue-700 text-white gap-2">
              <Download className="h-4 w-4" /> Preview Feed
            </Button>
          )}

          {(step === "previewing" || step === "importing") && (
            <div className="flex items-center justify-center gap-3 py-4 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">{step === "previewing" ? "Fetching feed from FTP..." : "Importing products..."}</span>
            </div>
          )}

          {step === "preview_done" && preview && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <CheckCircle className="h-4 w-4 text-green-500" />
                Feed found — <span className="text-blue-600">{preview.total.toLocaleString()} products</span> ready to import
              </div>
              <div className="bg-muted/50 border border-border rounded-lg overflow-hidden">
                <p className="text-xs text-muted-foreground px-3 py-2 border-b border-border font-medium">First 5 products preview:</p>
                {preview.preview.map((p, i) => (
                  <div key={i} className="px-3 py-2 border-b border-border last:border-0 text-xs">
                    <span className="font-medium text-foreground">{p.name || '(no name)'}</span>
                    <span className="text-muted-foreground ml-2">SKU: {p.sku || '-'}</span>
                    <span className="text-muted-foreground ml-2">Cost: £{(p.cost_price || 0).toFixed(2)}</span>
                    <span className="text-green-600 ml-2">Sell: £{(p.sell_price || 0).toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep("idle")} className="flex-1">Back</Button>
                <Button onClick={handleImport} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2">
                  <Download className="h-4 w-4" /> Import All {preview.total.toLocaleString()} Products
                </Button>
              </div>
            </div>
          )}

          {step === "done" && result && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-green-600">
                <CheckCircle className="h-5 w-5" />
                Import complete! {result.created.toLocaleString()} products imported.
              </div>
              <Button onClick={onClose} className="w-full">Done</Button>
            </div>
          )}

          {step === "error" && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 text-sm text-red-500">
                <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
              <Button variant="outline" onClick={() => setStep("idle")} className="w-full">Try Again</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}