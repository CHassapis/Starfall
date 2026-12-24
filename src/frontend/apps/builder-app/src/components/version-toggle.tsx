import { ChevronDownIcon } from "lucide-react";
import type { BookRules } from "@/lib/rules/version-groups";
import { cn } from "@/lib/utils";

/** The small button on a list row that opens to the other versions of the same thing (lib/rules/version-groups). */
export function VersionToggle({ name, versions, open, onToggle, className }: { name: string; versions: number; open: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={`${open ? "Hide" : "Show"} the ${versions} versions of ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn("flex h-7 shrink-0 items-center gap-1 self-center rounded-full border px-2 text-[11px] text-muted-foreground hover:bg-background max-sm:min-h-9", className)}
    >
      {versions} versions <ChevronDownIcon className={cn("size-3 transition-transform", open && "rotate-180")} />
    </button>
  );
}

/** Which rules a version follows, where several are listed. */
export function RulesTag({ rules }: { rules: BookRules }) {
  return <span className="shrink-0 rounded border px-1 text-[10px] leading-4 text-muted-foreground">{rules}</span>;
}
