import { useState, useRef, useEffect, useCallback } from 'react';
import { X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from 'lucide-react';

export default function PhotoLightbox({ photos, initialIndex = 0, onClose }) {
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragging = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const imgRef = useRef(null);

  const resetZoom = () => { setScale(1); setOffset({ x: 0, y: 0 }); };

  const goTo = (i) => { setIndex(i); resetZoom(); };
  const prev = () => goTo((index - 1 + photos.length) % photos.length);
  const next = () => goTo((index + 1) % photos.length);

  const onWheel = (e) => {
    e.preventDefault();
    setScale(s => Math.min(8, Math.max(1, s - e.deltaY * 0.002)));
    if (scale <= 1) setOffset({ x: 0, y: 0 });
  };

  const onMouseDown = (e) => {
    if (scale <= 1) return;
    dragging.current = true;
    lastPos.current = { x: e.clientX, y: e.clientY };
  };

  const onMouseMove = (e) => {
    if (!dragging.current) return;
    const dx = e.clientX - lastPos.current.x;
    const dy = e.clientY - lastPos.current.y;
    lastPos.current = { x: e.clientX, y: e.clientY };
    setOffset(o => ({ x: o.x + dx, y: o.y + dy }));
  };

  const onMouseUp = () => { dragging.current = false; };

  // Touch support
  const lastTouch = useRef(null);
  const lastPinchDist = useRef(null);

  const onTouchStart = (e) => {
    if (e.touches.length === 1) {
      lastTouch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      lastPinchDist.current = null;
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist.current = Math.sqrt(dx * dx + dy * dy);
    }
  };

  const onTouchMove = (e) => {
    e.preventDefault();
    if (e.touches.length === 2 && lastPinchDist.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const delta = dist - lastPinchDist.current;
      lastPinchDist.current = dist;
      setScale(s => Math.min(8, Math.max(1, s + delta * 0.01)));
    } else if (e.touches.length === 1 && lastTouch.current && scale > 1) {
      const dx = e.touches[0].clientX - lastTouch.current.x;
      const dy = e.touches[0].clientY - lastTouch.current.y;
      lastTouch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      setOffset(o => ({ x: o.x + dx, y: o.y + dy }));
    }
  };

  const onTouchEnd = () => { lastTouch.current = null; lastPinchDist.current = null; };

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [index]);

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
      onMouseMove={onMouseMove} onMouseUp={onMouseUp}>

      {/* Close */}
      <button onClick={onClose} className="absolute top-4 right-4 z-10 text-white bg-black/40 rounded-full p-2 hover:bg-black/60">
        <X className="h-6 w-6" />
      </button>

      {/* Zoom controls */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-black/40 rounded-full px-3 py-1.5">
        <button onClick={() => { setScale(s => Math.max(1, s - 0.5)); if (scale <= 1.5) setOffset({ x: 0, y: 0 }); }} className="text-white hover:text-slate-300">
          <ZoomOut className="h-5 w-5" />
        </button>
        <span className="text-white text-sm min-w-[40px] text-center">{Math.round(scale * 100)}%</span>
        <button onClick={() => setScale(s => Math.min(8, s + 0.5))} className="text-white hover:text-slate-300">
          <ZoomIn className="h-5 w-5" />
        </button>
        {scale > 1 && (
          <button onClick={resetZoom} className="text-white text-xs ml-1 underline hover:text-slate-300">Reset</button>
        )}
      </div>

      {/* Prev / Next */}
      {photos.length > 1 && (
        <>
          <button onClick={prev} className="absolute left-3 top-1/2 -translate-y-1/2 z-10 text-white bg-black/40 rounded-full p-2 hover:bg-black/60">
            <ChevronLeft className="h-7 w-7" />
          </button>
          <button onClick={next} className="absolute right-3 top-1/2 -translate-y-1/2 z-10 text-white bg-black/40 rounded-full p-2 hover:bg-black/60">
            <ChevronRight className="h-7 w-7" />
          </button>
        </>
      )}

      {/* Image */}
      <div className="overflow-hidden w-full h-full flex items-center justify-center"
        onWheel={onWheel}>
        <img
          ref={imgRef}
          src={photos[index]}
          alt={`photo ${index + 1}`}
          draggable={false}
          onMouseDown={onMouseDown}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          style={{
            transform: `scale(${scale}) translate(${offset.x / scale}px, ${offset.y / scale}px)`,
            cursor: scale > 1 ? 'grab' : 'zoom-in',
            maxWidth: '90vw',
            maxHeight: '85vh',
            objectFit: 'contain',
            userSelect: 'none',
            transition: dragging.current ? 'none' : 'transform 0.1s ease',
          }}
        />
      </div>

      {/* Counter */}
      {photos.length > 1 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white text-sm bg-black/40 rounded-full px-3 py-1">
          {index + 1} / {photos.length}
        </div>
      )}
    </div>
  );
}