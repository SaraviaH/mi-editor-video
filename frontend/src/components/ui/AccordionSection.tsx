import { ReactNode, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

interface AccordionSectionProps {
  title: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  action?: ReactNode;
  children: ReactNode;
}

export function AccordionSection({
  title,
  icon,
  defaultOpen = true,
  action,
  children,
}: AccordionSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-zinc-800/80">
      <div className="flex items-center justify-between px-3 py-2.5 hover:bg-zinc-900/60 transition">
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 text-left flex-1 cursor-pointer"
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          )}
          {icon}
          <span className="text-[11px] font-semibold tracking-wide text-zinc-200">
            {title}
          </span>
        </button>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {open && <div className="px-3 pb-3.5 pt-1 space-y-3">{children}</div>}
    </div>
  );
}
