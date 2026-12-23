import type { SignOutGate } from "@/components/auth/useSignOutGate";

export function SignOutNotice({ gate }: { gate: SignOutGate }) {
  return (
    <p role="status" className="text-sm text-blue-100/80 empty:sr-only">
      {gate === "held" &&
        "Najpierw musimy dokończyć poprzednie wylogowanie. Potrzebne jest do tego połączenie z internetem — potem formularz odblokuje się sam."}
    </p>
  );
}
