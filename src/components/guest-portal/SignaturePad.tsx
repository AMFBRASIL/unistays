import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";
import { cn } from "@/lib/utils";

interface SignaturePadProps {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  invalid?: boolean;
  className?: string;
}

/** Traço mínimo (em px de tela) para aceitar como assinatura e não um toque acidental. */
const MIN_INK = 60;

export function SignaturePad({ value, onChange, invalid, className }: SignaturePadProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const ink = useRef(0);
  const valueRef = useRef(value);
  const [hasInk, setHasInk] = useState(Boolean(value));

  valueRef.current = value;

  const setupContext = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return null;
    const dpr = canvas.width / Math.max(canvas.clientWidth, 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = "#0f172a";
    return ctx;
  }, []);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (canvas.width === Math.round(width * dpr) && canvas.height === Math.round(height * dpr)) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = setupContext();
    const saved = valueRef.current;
    if (ctx && saved) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, width, height);
      img.src = saved;
    }
  }, [setupContext]);

  useEffect(() => {
    resize();
    const observer = new ResizeObserver(() => resize());
    if (wrapRef.current) observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, [resize]);

  useEffect(() => {
    if (value) return;
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    ink.current = 0;
    setHasInk(false);
  }, [value]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* sem captura o traço continua enquanto o dedo estiver sobre o campo */
    }
    const ctx = setupContext();
    if (!ctx) return;
    drawing.current = true;
    const p = point(e);
    last.current = p;
    ctx.beginPath();
    ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    setHasInk(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    e.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const native = e.nativeEvent as PointerEvent;
    const events = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    const rect = e.currentTarget.getBoundingClientRect();
    const points = events.length
      ? events.map((ev) => ({ x: ev.clientX - rect.left, y: ev.clientY - rect.top }))
      : [point(e)];
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    for (const p of points) {
      ink.current += Math.hypot(p.x - last.current.x, p.y - last.current.y);
      ctx.lineTo(p.x, p.y);
      last.current = p;
    }
    ctx.stroke();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (ink.current >= MIN_INK || valueRef.current) onChange(canvas.toDataURL("image/png"));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    ink.current = 0;
    setHasInk(false);
    onChange(null);
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div
        ref={wrapRef}
        className={cn(
          "relative h-44 w-full overflow-hidden rounded-2xl border-2 border-dashed bg-white sm:h-48",
          invalid ? "border-red-300 bg-red-50/40" : value ? "border-teal-300" : "border-slate-300",
        )}
      >
        <div className="pointer-events-none absolute inset-x-6 bottom-10 flex items-end gap-2 border-b border-slate-300 pb-1">
          <span className="text-lg font-semibold leading-none text-slate-300">×</span>
        </div>
        {!hasInk && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 pb-6 text-slate-400">
            <PenLine className="h-6 w-6" />
            <span className="text-sm font-medium">Assine aqui com o dedo</span>
          </div>
        )}
        <canvas
          ref={canvasRef}
          aria-label="Campo de assinatura"
          role="img"
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className={cn(value ? "font-medium text-teal-700" : "text-slate-500")}>
          {value ? "Assinatura registrada" : hasInk ? "Continue o traço da sua assinatura" : "Use o dedo (ou o mouse) para assinar"}
        </span>
        <button
          type="button"
          onClick={clear}
          disabled={!hasInk && !value}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold text-slate-600 active:bg-slate-100 disabled:opacity-40"
        >
          <Eraser className="h-3.5 w-3.5" /> Limpar
        </button>
      </div>
    </div>
  );
}
