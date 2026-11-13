import { useRef, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { RotateCcw } from "lucide-react";

export default function SignaturePad({ onSign, onClear }) {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isEmpty, setIsEmpty] = useState(true);
  const lastPos = useRef(null);

  useEffect(() => {
    const ctx = canvasRef.current.getContext("2d");
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, []);

  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  };

  const startDrawing = (e) => {
    e.preventDefault();
    setIsDrawing(true);
    lastPos.current = getPos(e, canvasRef.current);
  };

  const draw = (e) => {
    e.preventDefault();
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastPos.current = pos;
    setIsEmpty(false);
  };

  const stopDrawing = (e) => {
    e?.preventDefault();
    if (!isDrawing) return;
    setIsDrawing(false);
    if (!isEmpty) {
      const canvas = canvasRef.current;
      const small = document.createElement("canvas");
      small.width = 300; small.height = 75;
      const ctx = small.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 300, 75);
      ctx.drawImage(canvas, 0, 0, 300, 75);
      onSign(small.toDataURL("image/jpeg", 0.6));
    }
  };

  const clear = () => {
    const canvas = canvasRef.current;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    setIsEmpty(true);
    onClear();
  };

  return (
    <div className="space-y-2">
      <div className="keep-light relative border-2 border-dashed border-border rounded-xl bg-white overflow-hidden" style={{ touchAction: "none" }}>
        <canvas ref={canvasRef} width={600} height={150} className="w-full cursor-crosshair"
          onMouseDown={startDrawing} onMouseMove={draw} onMouseUp={stopDrawing} onMouseLeave={stopDrawing}
          onTouchStart={startDrawing} onTouchMove={draw} onTouchEnd={stopDrawing} />
        {isEmpty && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <p className="text-muted-foreground text-sm select-none">Sign here</p>
          </div>
        )}
        <div className="absolute bottom-2 left-4 right-4 border-t border-border/50 pointer-events-none" />
      </div>
      <Button variant="outline" size="sm" onClick={clear} className="gap-1.5 text-xs" disabled={isEmpty}>
        <RotateCcw className="w-3 h-3" /> Clear Signature
      </Button>
    </div>
  );
}