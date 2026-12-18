export function VieaLogo({
  size = "md",
  showWordmark = true,
  subtitle,
}: {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  subtitle?: string;
}) {
  const iconBox =
    size === "sm"
      ? "w-7 h-7 rounded-lg"
      : size === "lg"
        ? "w-12 h-12 rounded-2xl"
        : "w-8 h-8 rounded-xl";

  const svgSize = size === "sm" ? 18 : size === "lg" ? 30 : 20;

  return (
    <div className="inline-flex items-center gap-2.5 select-none shrink-0">
      <div
        className={`${iconBox} viea-brand-badge flex items-center justify-center shadow-md shrink-0`}
        style={{
          background:
            "linear-gradient(135deg, var(--viea-accent, #06b6d4) 0%, #4f46e5 65%, #7c3aed 100%)",
        }}
      >
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Marco de fotograma minimalista + V estilizada con chispa de play */}
          <path
            d="M5.5 7.5L14.2 25.2C14.9 26.6 17.1 26.6 17.8 25.2L26.5 7.5"
            stroke="white"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M14.2 10.2L20.2 13.6C20.9 14 20.9 15 20.2 15.4L14.2 18.8C13.5 19.2 12.6 18.7 12.6 17.9V11.1C12.6 10.3 13.5 9.8 14.2 10.2Z"
            fill="white"
            fillOpacity="0.95"
          />
        </svg>
      </div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            className={`font-black tracking-[0.14em] ${
              size === "lg"
                ? "text-2xl"
                : size === "sm"
                  ? "text-xs"
                  : "text-sm"
            } text-zinc-100`}
          >
            VIEA
          </span>
          {subtitle && (
            <span className="text-[10px] font-medium text-zinc-400 tracking-normal mt-0.5">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
