import { useRef } from "react";

const FONTS = ["Arial", "Georgia", "Times New Roman", "Courier New", "Verdana", "Trebuchet MS"];
const SIZES = ["12px", "14px", "16px", "18px", "20px", "24px", "28px", "32px"];
const COLORS = ["#000000", "#374151", "#6b7280", "#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6", "#ec4899", "#ffffff"];

export default function RichTextEditor({ value, onChange }) {
  const editorRef = useRef(null);

  const exec = (cmd, val = null) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
    handleChange();
  };

  const handleChange = () => {
    onChange && onChange(editorRef.current?.innerHTML || "");
  };

  // Set initial content only once
  const handleRef = (el) => {
    if (el && editorRef.current !== el) {
      editorRef.current = el;
      if (el.innerHTML !== (value || "")) {
        el.innerHTML = value || "";
      }
    }
  };

  return (
    <div className="border border-input rounded-md bg-background overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 bg-muted/50 border-b border-input">
        {/* Font */}
        <select
          onChange={e => exec("fontName", e.target.value)}
          defaultValue=""
          className="text-xs border border-input rounded px-1 py-0.5 bg-background h-6"
          title="Font"
        >
          <option value="" disabled>Font</option>
          {FONTS.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
        </select>

        {/* Size */}
        <select
          onChange={e => {
            editorRef.current?.focus();
            // Use a temporary unique marker to apply font size safely
            const size = e.target.value;
            const sel = window.getSelection();
            if (!sel || sel.rangeCount === 0) return;
            const range = sel.getRangeAt(0);
            // Extract contents and wrap in a span
            const fragment = range.extractContents();
            const span = document.createElement("span");
            span.style.fontSize = size;
            span.appendChild(fragment);
            range.insertNode(span);
            // Move selection after inserted node
            const newRange = document.createRange();
            newRange.selectNodeContents(span);
            sel.removeAllRanges();
            sel.addRange(newRange);
            handleChange();
          }}
          defaultValue=""
          className="text-xs border border-input rounded px-1 py-0.5 bg-background h-6"
          title="Size"
        >
          <option value="" disabled>Size</option>
          {SIZES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <div className="w-px h-4 bg-border mx-0.5" />

        {/* Bold */}
        <button type="button" onMouseDown={e => { e.preventDefault(); exec("bold"); }}
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-accent font-bold text-sm">B</button>

        {/* Italic */}
        <button type="button" onMouseDown={e => { e.preventDefault(); exec("italic"); }}
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-accent italic text-sm">I</button>

        {/* Underline */}
        <button type="button" onMouseDown={e => { e.preventDefault(); exec("underline"); }}
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-accent underline text-sm">U</button>

        <div className="w-px h-4 bg-border mx-0.5" />

        {/* Colour swatches */}
        <div className="flex items-center gap-0.5">
          {COLORS.map(c => (
            <button
              key={c}
              type="button"
              title={c}
              onMouseDown={e => { e.preventDefault(); exec("foreColor", c); }}
              className="w-4 h-4 rounded-sm border border-input flex-shrink-0"
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        <div className="w-px h-4 bg-border mx-0.5" />

        {/* Lists */}
        <button type="button" onMouseDown={e => { e.preventDefault(); exec("insertUnorderedList"); }}
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-accent text-sm" title="Bullet list">
          •≡
        </button>
        <button type="button" onMouseDown={e => { e.preventDefault(); exec("insertOrderedList"); }}
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-accent text-sm" title="Numbered list">
          1≡
        </button>

        <div className="w-px h-4 bg-border mx-0.5" />

        {/* Clear */}
        <button type="button" onMouseDown={e => { e.preventDefault(); exec("removeFormat"); }}
          className="text-xs px-1.5 h-6 rounded hover:bg-accent border border-input bg-background" title="Clear formatting">
          Clear
        </button>
      </div>

      {/* Editable area */}
      <div
        ref={handleRef}
        contentEditable
        suppressContentEditableWarning
        onInput={handleChange}
        onBlur={handleChange}
        className="min-h-[120px] px-3 py-2 text-sm text-foreground focus:outline-none prose prose-sm max-w-none"
        style={{ lineHeight: "1.6" }}
      />
    </div>
  );
}