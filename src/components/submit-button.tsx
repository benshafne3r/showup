"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

/** Form submit button with a pending spinner (works with server actions). */
export function SubmitButton({
  children,
  pendingLabel,
  ...props
}: React.ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {/* Labels sit in spans: browser page translation replaces bare text
          nodes, and React then crashes removing a node that is gone. */}
      {pending ? (
        <span key="pending" className="contents">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span>{pendingLabel ?? "Working…"}</span>
        </span>
      ) : (
        <span key="idle" className="contents">
          {children}
        </span>
      )}
    </Button>
  );
}
