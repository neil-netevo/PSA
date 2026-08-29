import { useState, useRef } from "react";
import { Paperclip, X, Loader2, FileText } from "lucide-react";
import { base44 } from "@/api/base44Client";

// Reusable attachment picker for email composers.
// value: array of { url, name, size }  (size in bytes, optional)
// onChange: (nextArray) => void
export default function EmailAttachments({ value = [], onChange, disabled = false, compact = false }) {
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef(null);

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of files) {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        uploaded.push({ url: file_url, name: file.name, size: file.size });
      }
      onChange([...value, ...uploaded]);
    } catch (e) {
      alert("Failed to upload file: " + (e.message || e));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = (idx) => onChange(value.filter((_, i) => i !== idx));

  const fmtSize = (b) => {
    if (!b) return "";
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className={compact ? "" : "border border-dashed border-border rounded-lg p-2"}>
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md border border-input bg-background text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}
          {uploading ? "Uploading..." : "Attach file"}
        </button>
        {value.length > 0 && !compact && (
          <span className="text-xs text-muted-foreground">{value.length} attached</span>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={e => handleFiles(e.target.files)}
        />
      </div>

      {value.length > 0 && (
        <div className="mt-2 space-y-1">
          {value.map((att, idx) => (
            <div key={idx} className="flex items-center gap-2 bg-muted/60 border border-border rounded-md px-2 py-1.5">
              <FileText className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
              <a href={att.url} target="_blank" rel="noopener noreferrer" className="text-xs text-foreground hover:text-blue-600 hover:underline truncate flex-1" title={att.name}>
                {att.name}
              </a>
              {att.size ? <span className="text-xs text-muted-foreground flex-shrink-0">{fmtSize(att.size)}</span> : null}
              {!disabled && (
                <button type="button" onClick={() => remove(idx)} className="text-muted-foreground hover:text-red-500 flex-shrink-0">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}