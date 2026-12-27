import { useRef, useState } from "react";
import { Camera, CheckCircle2, ImagePlus, Loader2, RefreshCw, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.82;

/** Reduz a foto no próprio aparelho (fotos de celular costumam ter 4–12 MB). */
export async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Não foi possível ler esta imagem. Tente tirar a foto novamente."));
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Seu navegador não conseguiu processar a imagem.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function dataUrlToFile(dataUrl: string, name: string): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], name, { type: blob.type || "image/jpeg" });
}

interface PhotoCaptureProps {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  onError: (message: string) => void;
  facing: "environment" | "user";
  optional?: boolean;
  aspect?: "card" | "portrait";
}

export function PhotoCapture({
  id,
  label,
  hint,
  icon: Icon,
  value,
  onChange,
  onError,
  facing,
  optional,
  aspect = "card",
}: PhotoCaptureProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onError("Envie uma foto (JPG ou PNG).");
      return;
    }
    setBusy(true);
    try {
      onChange(await compressImage(file));
    } catch (error) {
      onError(error instanceof Error ? error.message : "Falha ao processar a foto.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2.5 flex items-start justify-between gap-2 px-1">
        <div>
          <p className="font-medium text-slate-900">
            {label}
            {optional && <span className="ml-1.5 text-xs font-normal text-slate-400">(opcional)</span>}
          </p>
          <p className="text-xs text-slate-500">{hint}</p>
        </div>
        {value && <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />}
      </div>

      <div
        className={cn(
          "relative overflow-hidden rounded-xl bg-slate-100",
          aspect === "portrait" ? "mx-auto aspect-[3/4] max-w-[240px]" : "aspect-[16/10]",
        )}
      >
        {value ? (
          <img src={value} alt={label} className="h-full w-full object-cover" />
        ) : (
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            className="flex h-full w-full flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl text-slate-500 active:bg-slate-200"
          >
            <Icon className="h-9 w-9 text-slate-400" />
            <span className="text-sm font-medium">Toque para fotografar</span>
          </button>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70">
            <Loader2 className="h-7 w-7 animate-spin text-teal-700" />
          </div>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          disabled={busy}
          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 text-sm font-semibold text-white active:bg-teal-800 disabled:opacity-60"
        >
          {value ? <RefreshCw className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          {value ? "Tirar de novo" : "Câmera"}
        </button>
        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          disabled={busy}
          className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 active:bg-slate-100 disabled:opacity-60"
        >
          <ImagePlus className="h-4 w-4" />
          Galeria
        </button>
      </div>
      {value && optional && (
        <button type="button" onClick={() => onChange(null)} className="mt-2 w-full text-center text-xs text-slate-500 underline">
          Remover foto
        </button>
      )}

      <input
        ref={cameraRef}
        id={`${id}-camera`}
        type="file"
        accept="image/*"
        capture={facing}
        className="hidden"
        onChange={handleFile}
      />
      <input ref={galleryRef} id={`${id}-gallery`} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}
