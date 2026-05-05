import { useState, useRef, useCallback } from "react";

/**
 * useDraggable — attach to a modal's header to make the whole modal draggable.
 * Returns { pos, dragHandleProps, modalStyle }
 *
 * Usage:
 *   const { dragHandleProps, modalStyle } = useDraggable();
 *   <div style={modalStyle} ...>
 *     <div {...dragHandleProps} className="... cursor-grab">Header</div>
 *   </div>
 */
export function useDraggable() {
  const [pos, setPos] = useState(null); // null = default centered position
  const startRef = useRef(null);

  const onMouseDown = useCallback((e) => {
    // Don't start drag if clicking interactive elements
    if (e.target.closest("button, input, select, textarea, a, [role=combobox]")) return;
    const el = e.currentTarget.closest("[data-draggable-modal]");
    if (!el) return;
    const rect = el.getBoundingClientRect();
    startRef.current = {
      mouseX: e.clientX, mouseY: e.clientY,
      origX: rect.left, origY: rect.top,
    };
    const onMove = (ev) => {
      if (!startRef.current) return;
      const dx = ev.clientX - startRef.current.mouseX;
      const dy = ev.clientY - startRef.current.mouseY;
      setPos({ x: startRef.current.origX + dx, y: startRef.current.origY + dy });
    };
    const onUp = () => {
      startRef.current = null;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, []);

  const modalStyle = pos
    ? { position: "fixed", left: pos.x, top: pos.y, transform: "none", margin: 0 }
    : {};

  const dragHandleProps = { onMouseDown, style: { cursor: "grab" } };

  return { pos, dragHandleProps, modalStyle };
}