import { useRef } from "react";

interface ScrubInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  precision?: number;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}

/**
 * Input numérico estilo Figma:
 * - Arrastra horizontalmente sobre la etiqueta para ajustar con precisión (scrub)
 * - O haz clic en el campo para escribir el número exacto
 */
export function ScrubInput({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  precision = 0,
  onChange,
  onCommit,
}: ScrubInputProps) {
  const startXRef = useRef(0);
  const startValRef = useRef(value);

  const clamp = (v: number) => {
    const snapped = Math.round(v / step) * step;
    return Number(Math.max(min, Math.min(max, snapped)).toFixed(precision));
  };

  const handleLabelMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    startXRef.current = e.clientX;
    startValRef.current = value;
    let latest = value;

    const sensitivity = (max - min) / 180;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startXRef.current;
      const mult = ev.shiftKey ? 0.25 : 1;
      latest = clamp(startValRef.current + dx * sensitivity * mult);
      onChange(latest);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (onCommit) onCommit(latest);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div className="flex items-center bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 focus-within:border-cyan-500 rounded-md overflow-hidden transition">
      <span
        onMouseDown={handleLabelMouseDown}
        className="px-2 py-1.5 text-[10px] font-semibold text-zinc-400 hover:text-cyan-300 cursor-ew-resize select-none shrink-0 border-r border-zinc-800/80 bg-zinc-950/50"
        title="Arrastra izquierda/derecha para ajustar (Shift = precisión fina)"
      >
        {label}
      </span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number(value.toFixed(precision))}
        onChange={(e) => {
          const next = clamp(Number(e.target.value));
          onChange(next);
          if (onCommit) onCommit(next);
        }}
        className="w-full min-w-0 bg-transparent px-2 py-1 text-xs font-mono text-zinc-100 outline-none text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      {unit && (
        <span className="pr-2 text-[10px] font-mono text-zinc-500 select-none">
          {unit}
        </span>
      )}
    </div>
  );
}
