import { AlertTriangleIcon, CircleHelpIcon, ScaleIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { PickMarks } from "@/lib/api/builder";
import type { DmException } from "@/lib/rules/option-filters";
import { cn } from "@/lib/utils";

/**
 * Asks before something is taken, or noted as allowed, on the DM's word. Nothing is taken as met silently: the server
 * refuses it without this answer, and keeps the answer with the pick.
 */
export function DmExceptionDialog({ exception, onClose, onAgreed }: { exception: DmException | null; onClose: () => void; onAgreed: (exception: DmException) => void }) {
  const held = exception?.ask === "held";
  return (
    <AlertDialog open={!!exception} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {held ? `Did your DM allow ${exception.name}?` : exception?.ask === "allow" ? `Does your DM allow ${exception.name}?` : `Take ${exception?.name} anyway?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {exception?.why} {held ? "Say yes only when your DM agreed to it" : "Take it only when your DM agreed to it"}: this character keeps a note of the
            exception, so anyone can see it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (exception) onAgreed(exception);
              onClose();
            }}
          >
            {held ? "Yes, the DM agreed" : "Take it (the DM agreed)"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * What is said about a pick the character is not known to meet the requirements of: that it does not, that only the DM
 * can tell, or that the DM allowed it (and when). The first two let the player note that the DM agreed.
 */
export function PickNote({
  elementId,
  name,
  marks,
  disabled,
  onAgree,
  className,
}: {
  elementId: string;
  name: string;
  marks: PickMarks;
  disabled?: boolean;
  /** Asks for the DM's word (DmExceptionDialog). */
  onAgree: (exception: DmException) => void;
  className?: string;
}) {
  const open = marks.warning || marks.askDm;
  if (!open && !marks.allowed) return null;
  const Icon = marks.warning ? AlertTriangleIcon : marks.askDm ? CircleHelpIcon : ScaleIcon;
  return (
    <p
      data-pick-note={marks.warning ? "warning" : marks.askDm ? "ask" : "allowed"}
      className={cn("text-xs", marks.warning ? "text-destructive" : marks.askDm ? "text-[var(--warning)]" : "text-muted-foreground", className)}
    >
      <Icon aria-hidden className="me-1 inline size-3.5 align-text-bottom" />
      {open || marks.allowed}
      {!open && marks.allowedAt && ` Noted on ${new Date(marks.allowedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}.`}
      {open && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAgree({ elementId, name, ask: "held", why: open })}
          className="ms-1.5 text-foreground underline underline-offset-2 hover:no-underline disabled:opacity-50 max-sm:min-h-9"
        >
          My DM agreed…
        </button>
      )}
    </p>
  );
}
