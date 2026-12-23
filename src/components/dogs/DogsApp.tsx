import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ServerError } from "@/components/auth/ServerError";
import { type Account, goToSignIn, loadDogs } from "@/components/dogs/api";
import { DogForm } from "@/components/dogs/DogForm";
import { DogList, type ListFocus } from "@/components/dogs/DogList";
import { RemoveDogDialog } from "@/components/dogs/RemoveDogDialog";
import { Button } from "@/components/ui/button";
import { type Dog, compareDogs } from "@/lib/dogs";

interface Props {
  /** The account the server confirmed when it rendered the page. */
  accountId: string;
}

type Data = { status: "loading" | "failed" } | { status: "ready"; account: Account; dogs: Dog[] };
type View = { name: "list"; focus: ListFocus } | { name: "form"; dog: Dog | null };

function headingFor(view: View): string {
  if (view.name === "list") return "Twoje psy";
  return view.dog ? "Edytuj profil psa" : "Dodaj psa";
}

export default function DogsApp({ accountId }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [data, setData] = useState<Data>({ status: "loading" });
  const [refreshes, setRefreshes] = useState(0);
  const [view, setView] = useState<View>({ name: "list", focus: null });
  const [removing, setRemoving] = useState<Dog | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let outdated = false;
    void loadDogs().then((result) => {
      if (outdated) return;
      if (result.kind === "signed_out") {
        goToSignIn();
      } else if (result.kind === "failed") {
        // Dogs that were already loaded stay on screen.
        setData((current) => (current.status === "ready" ? current : { status: "failed" }));
      } else if (result.account.id !== accountId) {
        // Another account signed in from another tab since this page was rendered.
        window.location.reload();
      } else {
        setData({ status: "ready", account: result.account, dogs: result.dogs.sort(compareDogs) });
      }
    });
    return () => {
      outdated = true;
    };
  }, [accountId, refreshes]);

  /** Loads the list again and ignores a load still in flight, which may predate the latest change. */
  function refresh() {
    setRefreshes((count) => count + 1);
  }

  function retry() {
    setData({ status: "loading" });
    refresh();
  }

  function changeDogs(change: (dogs: Dog[]) => Dog[]) {
    setData((current) =>
      current.status === "ready" ? { ...current, dogs: change(current.dogs).sort(compareDogs) } : current,
    );
    refresh();
  }

  function store(dog: Dog) {
    changeDogs((dogs) => [...dogs.filter(({ id }) => id !== dog.id), dog]);
  }

  function forget(dog: Dog) {
    changeDogs((dogs) => dogs.filter(({ id }) => id !== dog.id));
  }

  function openForm(dog: Dog | null) {
    setNotice("");
    setView({ name: "form", dog });
  }

  function handleSaved(dog: Dog) {
    store(dog);
    setNotice(`Zapisano profil psa ${dog.name}.`);
    setView({ name: "list", focus: { on: "edit", dogId: dog.id } });
  }

  function handleChangedElsewhere(dog: Dog) {
    store(dog);
    setView({ name: "form", dog });
  }

  function handleMissing(dog: Dog) {
    forget(dog);
    setNotice(`Profil psa ${dog.name} już nie istnieje. Lista jest aktualna.`);
    setView({ name: "list", focus: { on: "add" } });
  }

  function handleCancel(dog: Dog | null) {
    // A save that seemed to fail may still have reached the server.
    refresh();
    setView({ name: "list", focus: dog ? { on: "edit", dogId: dog.id } : { on: "add" } });
  }

  function handleRemoved(dog: Dog) {
    forget(dog);
    setRemoving(null);
    setNotice(`Usunięto profil psa ${dog.name}.`);
    headingRef.current?.focus();
  }

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} className="mb-4 text-3xl font-bold outline-none">
        {headingFor(view)}
      </h1>
      <p role="status" className="mb-4 text-sm wrap-anywhere text-blue-100/80 empty:hidden">
        {data.status === "loading" ? "Wczytywanie…" : notice}
      </p>

      {data.status === "failed" && (
        <div className="space-y-4">
          <ServerError message="Nie udało się wczytać psów. Sprawdź połączenie i spróbuj ponownie." />
          <Button
            type="button"
            className="h-11 w-full rounded-lg bg-purple-600 text-white hover:bg-purple-500"
            onClick={retry}
          >
            <RefreshCw />
            Spróbuj ponownie
          </Button>
        </div>
      )}

      {data.status === "ready" && view.name === "form" && (
        <DogForm
          dog={view.dog}
          onSaved={handleSaved}
          onChangedElsewhere={handleChangedElsewhere}
          onMissing={handleMissing}
          onCancel={handleCancel}
        />
      )}

      {data.status === "ready" && view.name === "list" && (
        <>
          <DogList
            dogs={data.dogs}
            focus={view.focus}
            onAdd={() => {
              openForm(null);
            }}
            onEdit={openForm}
            onRemove={(dog) => {
              setNotice("");
              setRemoving(dog);
            }}
          />
          {data.account.email && (
            <p className="mt-6 text-center text-xs break-all text-blue-100/60">Konto: {data.account.email}</p>
          )}
        </>
      )}

      {removing && (
        <RemoveDogDialog
          dog={removing}
          onRemoved={handleRemoved}
          onCancel={() => {
            setRemoving(null);
            // A removal that seemed to fail may still have reached the server.
            refresh();
          }}
        />
      )}
    </>
  );
}
