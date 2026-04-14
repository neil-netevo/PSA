import { useRef } from "react";

/**
 * A <th> that supports drag-to-resize via a handle on the right edge.
 */
export default function ResizableTh({ width, onWidthChange, children, className = "", onClick }) {
  const startX = useRef(null);
  const startW = useRef(null);

  const onMouseDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    startX.current = e.clientX;
    startW.current = width || e.currentTarget.parentElement.offsetWidth;

    const onMove = (me) => {
      const delta = me.clientX - startX.current;
      const newW = Math.max(60, startW.current + delta);
      onWidthChange(newW);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };

  return (
    <th
      style={width ? { width, minWidth: width, maxWidth: width } : {}}
      className={`relative px-4 py-3 text-left text-xs font-medium text-muted-foreground ${className}`}
      onClick={onClick}
    >
      {children}
      {/* Resize handle */}
      <span
        onMouseDown={onMouseDown}
        onClick={e => e.stopPropagation()}
        className="absolute right-0 top-0 h-full w-2 cursor-col-resize hover:bg-blue-400/40 rounded-r select-none z-10"
        title="Drag to resize"
      />
    </th>
  );
}