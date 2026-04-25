import { useState, useRef, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, PenLine, RotateCcw, Check, Loader2, ClipboardList, Maximize2, Minimize2 } from "lucide-react";

const TERMS = `By signing below, I authorise Click IT Group Ltd to carry out diagnostic and repair work on the device described above. I confirm that the information provided is accurate and that I have the authority to authorise this repair.

I understand that:
• A diagnosis fee may apply if the repair is not carried out.
• Click IT Group Ltd accepts no responsibility for data loss — please ensure all data is backed up before leaving your device.
• Items not collected within 90 days may be disposed of.
• Quoted prices may be subject to change upon further diagnosis.`;

export default function IntakeFormModal({ ticket, client, asset, onClose, onSaved }) {
  const [customerName, setCustomerName] = useState(client?.first_name ? `${client.first_name} ${client.last_name || ""}`.trim() : client?.company_name || "");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [signed, setSigned] = useState(false);
  const [staffName, setStaffName] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const lastPos = useRef(null);

  useEffect(() => {
    base44.auth.me().then(me => setStaffName(me?.full_name || me?.email || "")).catch(() => {});
  }, []);

  // Canvas drawing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#1e3a5f";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const src = e.touches ? e.touches[0] : e;
      return { x: src.clientX - rect.left, y: src.clientY - rect.top };
    };

    const onStart = (e) => { e.preventDefault(); drawing.current = true; lastPos.current = getPos(e); };
    const onMove = (e) => {
      e.preventDefault();
      if (!drawing.current) return;
      const pos = getPos(e);
      ctx.beginPath();
      ctx.moveTo(lastPos.current.x, lastPos.current.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      lastPos.current = pos;
      setSigned(true);
    };
    const onEnd = () => { drawing.current = false; };

    canvas.addEventListener("mousedown", onStart);
    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("mouseup", onEnd);
    canvas.addEventListener("touchstart", onStart, { passive: false });
    canvas.addEventListener("touchmove", onMove, { passive: false });
    canvas.addEventListener("touchend", onEnd);

    return () => {
      canvas.removeEventListener("mousedown", onStart);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("mouseup", onEnd);
      canvas.removeEventListener("touchstart", onStart);
      canvas.removeEventListener("touchmove", onMove);
      canvas.removeEventListener("touchend", onEnd);
    };
  }, []);

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    setSigned(false);
  };

  const handleSave = async () => {
    if (!signed) { alert("Please have the customer sign the form."); return; }
    if (!termsAccepted) { alert("Please confirm the customer has accepted the terms."); return; }
    setSaving(true);
    const signatureData = canvasRef.current.toDataURL("image/png");
    const form = await base44.entities.IntakeForm.create({
      ticket_id: ticket.id,
      client_id: ticket.client_id || "",
      asset_id: ticket.asset_id || "",
      customer_name: customerName,
      customer_signature: signatureData,
      signed_at: new Date().toISOString(),
      device_description: asset ? `${asset.manufacturer || ""} ${asset.model || ""} ${asset.asset_type || ""}`.trim() : "",
      reported_issue: ticket.description || ticket.title || "",
      accessories: ticket.custom_fields?.accessories_info || {},
      terms_accepted: true,
      staff_name: staffName,
    });
    setSaving(false);
    onSaved(form);
  };

  const ticketNum = ticket.ticket_number || ticket.id?.slice(0, 6);
  const accessories = ticket.custom_fields?.accessories_info || {};
  const accList = [...(accessories.bags || []), ...(accessories.accessories || [])].filter(Boolean);

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[70] p-4">
      <div className={`bg-background border border-border rounded-xl flex flex-col overflow-hidden shadow-2xl transition-all duration-200 ${fullscreen ? "w-full h-full max-w-none" : "w-full max-w-3xl max-h-[95vh]"}`}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-card flex-shrink-0">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-blue-500" />
            Workshop Intake Form — #{ticketNum}
          </h2>
          <div className="flex items-center gap-2">
            <button onClick={() => setFullscreen(f => !f)} className="text-muted-foreground hover:text-foreground" title={fullscreen ? "Exit fullscreen" : "Fullscreen"}>
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">

          {/* Business header */}
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/30 rounded-lg px-4 py-3">
            <p className="text-sm font-bold text-foreground">Click IT Group Ltd</p>
            <p className="text-xs text-muted-foreground">11 Brook Square, Rugeley, WS15 2DU · +44 1 889 579 990</p>
          </div>

          {/* Customer & Device info */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Customer</label>
              <p className="text-sm text-foreground font-medium">{client?.company_name || "—"}</p>
              {(client?.first_name || client?.last_name) && <p className="text-xs text-muted-foreground">{client.first_name} {client.last_name}</p>}
              {client?.phone && <p className="text-xs text-muted-foreground">{client.phone}</p>}
              {client?.email && <p className="text-xs text-muted-foreground">{client.email}</p>}
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Device</label>
              {asset ? (
                <>
                  <p className="text-sm text-foreground font-medium">{asset.name}</p>
                  {asset.manufacturer && <p className="text-xs text-muted-foreground">{asset.manufacturer} {asset.model}</p>}
                  {asset.serial_number && <p className="text-xs text-muted-foreground">S/N: {asset.serial_number}</p>}
                  {asset.asset_type && <p className="text-xs text-muted-foreground">{asset.asset_type}</p>}
                </>
              ) : (
                <p className="text-xs text-muted-foreground italic">No device linked</p>
              )}
            </div>
          </div>

          {/* Reported issue */}
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Reported Issue</label>
            <div className="bg-muted/50 border border-border rounded-lg px-3 py-2 text-sm text-foreground min-h-[60px]">
              {ticket.description || ticket.title || "—"}
            </div>
          </div>

          {/* Accessories */}
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Items Left with Device</label>
            {accList.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {accList.map((a, i) => (
                  <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-muted border border-border text-foreground">{a}</span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No accessories noted</p>
            )}
            {accessories.notes && <p className="text-xs text-muted-foreground mt-1">{accessories.notes}</p>}
          </div>

          {/* Terms */}
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Terms & Conditions</label>
            <div className="bg-muted/30 border border-border rounded-lg px-3 py-3 text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
              {TERMS}
            </div>
            <label className="flex items-center gap-2 mt-2 cursor-pointer">
              <input type="checkbox" checked={termsAccepted} onChange={e => setTermsAccepted(e.target.checked)}
                className="rounded border-border" />
              <span className="text-xs text-foreground">Customer has read and accepts the above terms</span>
            </label>
          </div>

          {/* Customer name */}
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Customer Name (print)</label>
            <input
              value={customerName}
              onChange={e => setCustomerName(e.target.value)}
              placeholder="Full name..."
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          {/* Signature pad */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Customer Signature</label>
              {signed && (
                <button onClick={clearSignature} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  <RotateCcw className="h-3 w-3" /> Clear
                </button>
              )}
            </div>
            <div className="border-2 border-dashed border-border rounded-lg overflow-hidden bg-white relative">
              <canvas
                ref={canvasRef}
                width={900}
                height={200}
                className="w-full touch-none cursor-crosshair block"
                style={{ height: fullscreen ? "240px" : "200px" }}
              />
              {!signed && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="flex items-center gap-2 text-muted-foreground/50">
                    <PenLine className="h-4 w-4" />
                    <span className="text-sm">Sign here</span>
                  </div>
                </div>
              )}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">Date: {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
          </div>

          {/* Staff */}
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Staff Member</label>
            <input
              value={staffName}
              onChange={e => setStaffName(e.target.value)}
              placeholder="Staff name..."
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

        </div>

        {/* Footer */}
        <div className="flex justify-between items-center px-5 py-3.5 border-t border-border bg-card flex-shrink-0 gap-3">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={handleSave}
            disabled={saving || !signed || !termsAccepted}
            className="bg-blue-600 hover:bg-blue-700 gap-1.5"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Signed Form"}
          </Button>
        </div>
      </div>
    </div>
  );
}