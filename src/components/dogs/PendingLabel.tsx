import type { ReactNode } from "react";

interface PendingLabelProps {
  pending: boolean;
  pendingText: string;
  icon: ReactNode;
  children: ReactNode;
}

/** Button content like SubmitButton's, but driven by the request, which useFormStatus does not track. */
export function PendingLabel({ pending, pendingText, icon, children }: PendingLabelProps) {
  return (
    <>
      {pending ? <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : icon}
      {pending ? pendingText : children}
    </>
  );
}
