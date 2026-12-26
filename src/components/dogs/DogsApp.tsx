import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { ServerError } from "@/components/auth/ServerError";
import { DogForm } from "@/components/dogs/DogForm";
import { DogList, type ListFocus } from "@/components/dogs/DogList";
import { type DogsState, DogSync } from "@/components/dogs/dog-sync";
import { InstallCard } from "@/components/dogs/InstallCard";
import { OfflineNotice, OfflineRetry } from "@/components/dogs/OfflineBar";
import { PendingLabel } from "@/components/dogs/PendingLabel";
import { RemoveDogDialog } from "@/components/dogs/RemoveDogDialog";
import { Button } from "@/components/ui/button";
import { RemoveVaccinationDialog } from "@/components/vaccinations/RemoveVaccinationDialog";
import { UpcomingVaccinations } from "@/components/vaccinations/UpcomingVaccinations";
import { VaccinationForm } from "@/components/vaccinations/VaccinationForm";
import { VaccinationList, type VaccinationListFocus } from "@/components/vaccinations/VaccinationList";
import type { Dog } from "@/lib/dogs";
import { cn } from "@/lib/utils";
import { type Vaccination, vaccinationName } from "@/lib/vaccinations";

interface Props {
  /** The account the server confirmed when it rendered the page. The page stored for opening offline has none. */
  accountId?: string;
}

type View =
  | { name: "list"; focus: ListFocus }
  | { name: "form"; dog: Dog | null }
  // The dog as it was when the view was opened. A refresh may have changed it since.
  | { name: "vaccinations"; dog: Dog; focus: VaccinationListFocus }
  | { name: "vaccination-form"; dog: Dog; vaccination: Vaccination | null };

// Explains the disabled controls to screen readers.
const CONNECTION_ID = "connection-state";

const LIST_AFTER_MISSING_DOG: View = { name: "list", focus: { on: "add" } };

function headingFor(view: View): string {
  switch (view.name) {
    case "list":
      return "Twoje psy";
    case "form":
      return view.dog ? "Edytuj profil psa" : "Dodaj psa";
    case "vaccinations":
      return `Szczepienia: ${view.dog.name}`;
    case "vaccination-form":
      return `${view.vaccination ? "Edytuj" : "Dodaj"} szczepienie: ${view.dog.name}`;
  }
}

function missingDogText(dog: Dog): string {
  return `Profil psa ${dog.name} już nie istnieje. Lista jest aktualna.`;
}

/** Shows the current name of a dog that was renamed elsewhere. */
function withCurrentDog(view: View, dogs: Dog[]): View {
  if (view.name !== "vaccinations" && view.name !== "vaccination-form") return view;
  return { ...view, dog: dogs.find(({ id }) => id === view.dog.id) ?? view.dog };
}

function put<T extends { id: string }>(items: T[], item: T): T[] {
  return [...without(items, item), item];
}

function without<T extends { id: string }>(items: T[], item: T): T[] {
  return items.filter(({ id }) => id !== item.id);
}

export default function DogsApp({ accountId }: Props) {
  const [sync] = useState(() => new DogSync(accountId));
  const state = useSyncExternalStore(sync.subscribe, sync.getState, sync.getServerState);
  useEffect(() => sync.start(), [sync]);

  return (
    <div hidden={state.isConcealed}>
      {/* The key drops an open form or dialog, with everything typed in it, when the account's data is cleared. */}
      <DogsScreen key={state.generation} sync={sync} state={state} hasConfirmedAccount={accountId !== undefined} />
    </div>
  );
}

interface ScreenProps {
  sync: DogSync;
  state: DogsState;
  hasConfirmedAccount: boolean;
}

function DogsScreen({ sync, state, hasConfirmedAccount }: ScreenProps) {
  const { content, generation, isRefreshing } = state;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [openedView, setView] = useState<View>({ name: "list", focus: null });
  const view = content.status === "ready" ? withCurrentDog(openedView, content.dogs) : openedView;
  const [removing, setRemoving] = useState<Dog | null>(null);
  const [removingVaccination, setRemovingVaccination] = useState<Vaccination | null>(null);
  const [notice, setNotice] = useState("");

  const connection = content.status === "ready" ? content.connection : null;
  const isOffline = connection === "offline";
  const canChange = connection === "online";
  const blockedBy = canChange ? undefined : CONNECTION_ID;

  const [previousConnection, setPreviousConnection] = useState(connection);
  if (connection !== previousConnection) {
    setPreviousConnection(connection);
    if (connection === "offline") setNotice("");
    else if (previousConnection === "offline" && canChange) setNotice("Połączenie wróciło. Dane są aktualne.");
  }

  // An open form stays, like a dog's own form: saving will find out, and nothing typed disappears before that.
  if (
    openedView.name === "vaccinations" &&
    content.status === "ready" &&
    !content.dogs.some(({ id }) => id === openedView.dog.id)
  ) {
    setRemovingVaccination(null);
    setNotice(missingDogText(openedView.dog));
    setView(LIST_AFTER_MISSING_DOG);
  }

  useEffect(() => {
    // Nothing in a dog's newly opened screen asks for the focus, so it starts at the dog's name.
    if (openedView.name === "vaccinations" && !openedView.focus) headingRef.current?.focus();
  }, [openedView]);

  const hasRetried = useRef(false);
  useEffect(() => {
    if (connection !== "online" || !hasRetried.current) return;
    hasRetried.current = false;
    // The retry button is gone. If it had the focus, the focus needs a new place.
    if (document.activeElement === document.body) headingRef.current?.focus();
  }, [connection]);

  function store(dog: Dog): boolean {
    return sync.change(generation, (records) => ({ ...records, dogs: put(records.dogs, dog) }));
  }

  function forget(dog: Dog): boolean {
    return sync.change(generation, (records) => ({ ...records, dogs: without(records.dogs, dog) }));
  }

  function storeVaccination(vaccination: Vaccination): boolean {
    return sync.change(generation, (records) => ({
      ...records,
      vaccinations: put(records.vaccinations, vaccination),
    }));
  }

  function forgetVaccination(vaccination: Vaccination): boolean {
    return sync.change(generation, (records) => ({
      ...records,
      vaccinations: without(records.vaccinations, vaccination),
    }));
  }

  function openForm(dog: Dog | null) {
    setNotice("");
    setView({ name: "form", dog });
  }

  function handleSaved(dog: Dog) {
    if (!store(dog)) return;
    setNotice(`Zapisano profil psa ${dog.name}.`);
    setView({ name: "list", focus: { on: "edit", dogId: dog.id } });
  }

  function handleChangedElsewhere(dog: Dog) {
    if (store(dog)) setView({ name: "form", dog });
  }

  function handleMissing(dog: Dog) {
    if (!forget(dog)) return;
    setNotice(missingDogText(dog));
    setView(LIST_AFTER_MISSING_DOG);
  }

  function handleCancel(dog: Dog | null) {
    // A save that seemed to fail may still have reached the server.
    sync.refresh();
    setView({ name: "list", focus: dog ? { on: "edit", dogId: dog.id } : { on: "add" } });
  }

  function handleRemoved(dog: Dog) {
    if (!forget(dog)) return;
    setRemoving(null);
    setNotice(`Usunięto profil psa ${dog.name}.`);
    headingRef.current?.focus();
  }

  function openVaccinations(dog: Dog, focus: VaccinationListFocus) {
    setView({ name: "vaccinations", dog, focus });
  }

  function openVaccinationsFromHome(dog: Dog) {
    setNotice("");
    openVaccinations(dog, null);
  }

  function openVaccinationForm(dog: Dog, vaccination: Vaccination | null) {
    setNotice("");
    setView({ name: "vaccination-form", dog, vaccination });
  }

  function handleVaccinationSaved(dog: Dog, vaccination: Vaccination) {
    if (!storeVaccination(vaccination)) return;
    setNotice(`Zapisano szczepienie: ${vaccinationName(vaccination)}.`);
    openVaccinations(dog, { on: "edit", vaccinationId: vaccination.id });
  }

  function handleVaccinationChangedElsewhere(dog: Dog, vaccination: Vaccination) {
    if (storeVaccination(vaccination)) setView({ name: "vaccination-form", dog, vaccination });
  }

  function handleVaccinationMissing(dog: Dog, vaccination: Vaccination) {
    if (!forgetVaccination(vaccination)) return;
    setNotice(`Szczepienie ${vaccinationName(vaccination)} już nie istnieje. Lista jest aktualna.`);
    openVaccinations(dog, { on: "add" });
  }

  function handleVaccinationCancel(dog: Dog, vaccination: Vaccination | null) {
    // A save that seemed to fail may still have reached the server.
    sync.refresh();
    openVaccinations(dog, vaccination ? { on: "edit", vaccinationId: vaccination.id } : { on: "add" });
  }

  function handleVaccinationRemoved(vaccination: Vaccination) {
    if (!forgetVaccination(vaccination)) return;
    setRemovingVaccination(null);
    setNotice(`Usunięto szczepienie: ${vaccinationName(vaccination)}.`);
    headingRef.current?.focus();
  }

  function handleSignedOut() {
    // A late answer about a session that has already ended says nothing about the current one.
    if (sync.isCurrent(generation)) sync.endSession();
  }

  function statusText(): string {
    if (content.status === "loading") return "Wczytywanie…";
    if (connection === "checking") return "Sprawdzamy, czy dane są aktualne…";
    return notice;
  }

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} className="mb-4 text-3xl font-bold wrap-anywhere outline-none">
        {headingFor(view)}
      </h1>
      <div
        className={cn(
          "text-sm",
          isOffline && "mb-4 rounded-2xl border border-amber-400/30 bg-amber-900/30 p-4 text-amber-100",
        )}
      >
        <div
          id={CONNECTION_ID}
          role="status"
          className={cn("wrap-anywhere empty:sr-only", !isOffline && "mb-4 text-blue-100/80")}
        >
          {statusText()}
          {content.status === "ready" && isOffline && <OfflineNotice refreshedAt={content.refreshedAt} />}
          {content.status === "failed" && !hasConfirmedAccount && (
            // DogsShell.astro looks for this attribute.
            <div data-nothing-saved className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
              <p className="text-base font-semibold text-white">Na tym urządzeniu nie ma zapisanych psów</p>
              <p className="mt-1">
                Sprawdź połączenie z internetem i spróbuj ponownie. Jeśli nie jesteś zalogowany(-a), zaloguj się, gdy
                połączenie wróci.
              </p>
            </div>
          )}
        </div>
        {isOffline && (
          <OfflineRetry
            isRefreshing={isRefreshing}
            onRetry={() => {
              hasRetried.current = true;
              sync.refresh();
            }}
          />
        )}
      </div>

      {content.status === "failed" && (
        <div className="space-y-4">
          {hasConfirmedAccount && (
            <ServerError message="Nie udało się wczytać psów. Sprawdź połączenie i spróbuj ponownie." />
          )}
          <Button
            type="button"
            aria-disabled={isRefreshing}
            className="h-11 w-full rounded-lg bg-purple-600 text-white hover:bg-purple-500 aria-disabled:opacity-50"
            onClick={() => {
              if (!isRefreshing) sync.refresh();
            }}
          >
            <PendingLabel pending={isRefreshing} pendingText="Wczytywanie…" icon={<RefreshCw />}>
              Spróbuj ponownie
            </PendingLabel>
          </Button>
        </div>
      )}

      {content.status === "ready" && view.name === "form" && (
        <DogForm
          dog={view.dog}
          blockedBy={blockedBy}
          onSaved={handleSaved}
          onChangedElsewhere={handleChangedElsewhere}
          onMissing={handleMissing}
          onFailed={sync.refresh}
          onSignedOut={handleSignedOut}
          onCancel={handleCancel}
        />
      )}

      {content.status === "ready" && view.name === "list" && (
        <>
          <UpcomingVaccinations
            dogs={content.dogs}
            vaccinations={content.vaccinations}
            onOpen={openVaccinationsFromHome}
          />
          <DogList
            dogs={content.dogs}
            focus={view.focus}
            blockedBy={blockedBy}
            onAdd={() => {
              openForm(null);
            }}
            onOpenVaccinations={openVaccinationsFromHome}
            onEdit={openForm}
            onRemove={(dog) => {
              setNotice("");
              setRemoving(dog);
            }}
          />
          {/* Installing needs a connection. */}
          {canChange && <InstallCard onClosed={() => headingRef.current?.focus()} />}
          {content.account.email && (
            <p className="mt-6 text-center text-xs break-all text-blue-100/60">Konto: {content.account.email}</p>
          )}
        </>
      )}

      {content.status === "ready" && view.name === "vaccinations" && (
        <VaccinationList
          vaccinations={content.vaccinations.filter((vaccination) => vaccination.dog_id === view.dog.id)}
          focus={view.focus}
          blockedBy={blockedBy}
          onAdd={() => {
            openVaccinationForm(view.dog, null);
          }}
          onEdit={(vaccination) => {
            openVaccinationForm(view.dog, vaccination);
          }}
          onRemove={(vaccination) => {
            setNotice("");
            setRemovingVaccination(vaccination);
          }}
          onBack={() => {
            setNotice("");
            setView({ name: "list", focus: { on: "vaccinations", dogId: view.dog.id } });
          }}
        />
      )}

      {content.status === "ready" && view.name === "vaccination-form" && (
        <VaccinationForm
          dog={view.dog}
          vaccination={view.vaccination}
          blockedBy={blockedBy}
          onSaved={(vaccination) => {
            handleVaccinationSaved(view.dog, vaccination);
          }}
          onChangedElsewhere={(vaccination) => {
            handleVaccinationChangedElsewhere(view.dog, vaccination);
          }}
          onMissing={(vaccination) => {
            handleVaccinationMissing(view.dog, vaccination);
          }}
          onDogMissing={() => {
            handleMissing(view.dog);
          }}
          onFailed={sync.refresh}
          onSignedOut={handleSignedOut}
          onCancel={(vaccination) => {
            handleVaccinationCancel(view.dog, vaccination);
          }}
        />
      )}

      {removingVaccination && content.status === "ready" && view.name === "vaccinations" && (
        <RemoveVaccinationDialog
          dog={view.dog}
          vaccination={removingVaccination}
          isOffline={!canChange}
          onRemoved={handleVaccinationRemoved}
          onFailed={sync.refresh}
          onSignedOut={handleSignedOut}
          onCancel={() => {
            setRemovingVaccination(null);
            // A removal that seemed to fail may still have reached the server.
            sync.refresh();
          }}
        />
      )}

      {removing && content.status === "ready" && (
        <RemoveDogDialog
          dog={removing}
          isOffline={!canChange}
          onRemoved={handleRemoved}
          onFailed={sync.refresh}
          onSignedOut={handleSignedOut}
          onCancel={() => {
            setRemoving(null);
            // A removal that seemed to fail may still have reached the server.
            sync.refresh();
          }}
        />
      )}
    </>
  );
}
