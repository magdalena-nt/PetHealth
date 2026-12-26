// Access test: proves the database, and the app's API when BASE_URL is set, let only the owner read or change a dog.
// Also runs the vaccination checks from vaccinations-access.mjs, with the same two accounts.
// Local services only. Run with `npm run test:access`; variables set in the shell take precedence over .env.
// Each run leaves two disposable accounts behind, because deleting accounts needs a service-role key.

import { randomUUID } from "node:crypto";
import {
  CHECK_VIOLATION,
  UNIQUE_VIOLATION,
  check,
  checkApi,
  checkError,
  checkNoGrant,
  checkRows,
  connect,
  connectToApp,
  failedChecks,
  readConfig,
  signInToApp,
  signUp,
  utcDate,
} from "./access-helpers.mjs";
import { checkVaccinationRoutes, checkVaccinations } from "./vaccinations-access.mjs";

const dogsOf = (client) => client.from("dogs");
const readDog = (client, id) => dogsOf(client).select().eq("id", id);

async function checkUnchanged(name, owner, dog) {
  const result = await readDog(owner.client, dog.id);
  checkRows(name, result, (rows) => rows.length === 1 && JSON.stringify(rows[0]) === JSON.stringify(dog));
}

async function checkOwnerWrites(owner) {
  const id = randomUUID();
  const values = { id, name: "Azor", breed: "Beagle", birth_date: "2020-02-29" };
  const created = await dogsOf(owner.client).insert(values).select();
  checkRows(
    "owner creates a dog with a client-supplied id",
    created,
    ([dog]) =>
      Object.entries(values).every(([column, value]) => dog?.[column] === value) &&
      dog.owner_id === owner.id &&
      dog.version === 1,
  );
  if (!created.data?.length) throw new Error("Without the owner's dog the remaining checks prove nothing.");

  checkRows("owner reads the dog", await readDog(owner.client, id), (rows) => rows.length === 1 && rows[0].id === id);

  const edited = await dogsOf(owner.client).update({ name: "Luna", breed: null }).eq("id", id).select();
  checkRows(
    "owner edits the dog, which increments version and updated_at",
    edited,
    ([dog]) =>
      dog?.name === "Luna" &&
      dog.breed === null &&
      dog.birth_date === values.birth_date &&
      dog.version === 2 &&
      dog.created_at === created.data[0].created_at &&
      dog.updated_at !== created.data[0].updated_at,
  );

  const again = await dogsOf(owner.client).update({ breed: "Mieszaniec" }).eq("id", id).select();
  checkRows("a second edit increments version again", again, ([dog]) => dog?.version === 3);
  if (!again.data?.length) throw new Error("Without the edited dog the remaining checks prove nothing.");
  return again.data[0];
}

async function checkLimits(owner, dog) {
  const longest = "Ł".repeat(80);
  const accepted = [
    ["a name-only dog", { name: "Ada" }],
    ["an 80-character name and breed", { name: longest, breed: longest }],
  ];
  for (const [label, values] of accepted) {
    checkRows(`${label} is accepted`, await dogsOf(owner.client).insert(values).select(), (rows) => rows.length === 1);
  }

  const rejected = [
    ["an empty name", { name: "" }],
    ["a blank name", { name: " \t\n " }],
    ["an 81-character name", { name: `${longest}Ł` }],
    ["a blank breed", { name: "Ada", breed: "   " }],
    ["an 81-character breed", { name: "Ada", breed: `${longest}Ł` }],
  ];
  for (const [label, values] of rejected) {
    checkError(`${label} is rejected on create`, await dogsOf(owner.client).insert(values).select(), CHECK_VIOLATION);
    checkError(
      `${label} is rejected on edit`,
      await dogsOf(owner.client).update(values).eq("id", dog.id).select(),
      CHECK_VIOLATION,
    );
  }
}

async function checkProtectedColumns(owner, unrelated, dog) {
  const inserts = [
    ["owner_id to another account", { owner_id: unrelated.id }],
    ["owner_id to their own account", { owner_id: owner.id }],
    ["version", { version: 7 }],
  ];
  for (const [label, values] of inserts) {
    const result = await dogsOf(owner.client)
      .insert({ name: "Ada", ...values })
      .select();
    checkNoGrant(`owner cannot set ${label} on create`, result);
  }

  const updates = [
    ["owner_id", { owner_id: unrelated.id }],
    ["version", { version: 7 }],
    ["id", { id: randomUUID() }],
  ];
  for (const [label, values] of updates) {
    const result = await dogsOf(owner.client).update(values).eq("id", dog.id).select();
    checkNoGrant(`owner cannot set ${label} on edit`, result);
  }
  await checkUnchanged("the dog is unchanged after the rejected owner writes", owner, dog);
}

// RLS hides other accounts' rows, so denied reads, edits and removals succeed with no rows.
async function checkUnrelatedAccount(owner, unrelated, dog) {
  const { client } = unrelated;
  const none = (rows) => rows.length === 0;

  const own = await dogsOf(client).insert({ name: "Łatka" }).select();
  checkRows("unrelated account can use its own dogs", own, (rows) => rows[0]?.owner_id === unrelated.id);
  checkRows(
    "unrelated account lists only its own dogs",
    await dogsOf(client).select(),
    (rows) => rows.length === 1 && rows[0].id === own.data?.[0]?.id,
  );

  checkRows("unrelated account cannot read the known dog", await readDog(client, dog.id), none);
  checkRows(
    "unrelated account cannot edit the known dog",
    await dogsOf(client).update({ name: "Changed" }).eq("id", dog.id).select(),
    none,
  );
  await checkUnchanged("the dog is unchanged after the unrelated edit", owner, dog);
  checkRows(
    "unrelated account cannot remove the known dog",
    await dogsOf(client).delete().eq("id", dog.id).select(),
    none,
  );
  await checkUnchanged("the dog still exists after the unrelated removal", owner, dog);

  checkError(
    "unrelated account cannot reuse the known dog's id",
    await dogsOf(client).insert({ id: dog.id, name: "Changed" }).select(),
    UNIQUE_VIOLATION,
  );
  checkNoGrant(
    "unrelated account cannot create a dog for the owner",
    await dogsOf(client).insert({ name: "Changed", owner_id: owner.id }).select(),
  );
  checkNoGrant(
    "unrelated account cannot take over the known dog",
    await dogsOf(client).update({ owner_id: unrelated.id }).eq("id", dog.id).select(),
  );
  await checkUnchanged("the dog is unchanged after all unrelated writes", owner, dog);
}

async function checkAnonymousVisitor(config, owner, dog) {
  const client = connect(config);
  checkNoGrant("anonymous visitor cannot read the known dog", await readDog(client, dog.id));
  checkNoGrant("anonymous visitor cannot create a dog", await dogsOf(client).insert({ name: "Changed" }));
  checkNoGrant(
    "anonymous visitor cannot edit the known dog",
    await dogsOf(client).update({ name: "Changed" }).eq("id", dog.id),
  );
  checkNoGrant("anonymous visitor cannot remove the known dog", await dogsOf(client).delete().eq("id", dog.id));
  await checkUnchanged("the dog is unchanged after the anonymous writes", owner, dog);
}

async function checkOwnerRemoval(owner, dog) {
  const removed = await dogsOf(owner.client).delete().eq("id", dog.id).select();
  checkRows("owner removes the dog", removed, (rows) => rows.length === 1 && rows[0].id === dog.id);
  checkRows("the removed dog is gone", await readDog(owner.client, dog.id), (rows) => rows.length === 0);
}

function checkApiError(name, response, status, code) {
  checkApi(name, response, status, (json) => json.error?.code === code && !("dog" in json));
}

const dogPath = (id) => `/api/dogs/${id}`;
const editable = ({ name, breed, birth_date }) => ({ name, breed, birth_date });

async function checkNotCreated(name, owner, ids) {
  checkRows(name, await dogsOf(owner.client).select().in("id", ids), (rows) => rows.length === 0);
}

async function checkApiCreate(api, owner) {
  const id = randomUUID();
  const values = { name: "Burek", breed: "Beagle", birth_date: "2020-02-29" };
  const isDog = ({ dog }) =>
    dog?.id === id && dog.version === 1 && JSON.stringify(editable(dog)) === JSON.stringify(values);

  checkApi("owner creates a dog", await api("POST", "/api/dogs", { body: { id, ...values } }), 201, isDog);
  checkApi("repeating the create returns it", await api("POST", "/api/dogs", { body: { id, ...values } }), 200, isDog);
  checkApi(
    "reusing the id with other values returns the current dog",
    await api("POST", "/api/dogs", { body: { id, ...values, name: "Changed" } }),
    409,
    (json) => json.error?.code === "conflict" && isDog(json),
  );
  const stored = await readDog(owner.client, id);
  checkRows("API: repeated creates leave exactly one unchanged dog", stored, (rows) => {
    return rows.length === 1 && isDog({ dog: rows[0] });
  });
  if (!stored.data?.length) throw new Error("Without the owner's dog the remaining API checks prove nothing.");
  return stored.data[0];
}

async function checkApiAccepted(api, owner, unrelated) {
  const accepted = [
    ["a name-only dog", { name: "Lord" }, { name: "Lord", breed: null, birth_date: null }],
    ["empty optional fields", { name: " Łatka ", breed: " ", birth_date: "" }, { name: "Łatka", breed: null }],
    ["80 characters outside the basic plane", { name: "🐕".repeat(80) }, {}],
    ["today in Poland just after midnight", { name: "Zorro", birth_date: utcDate(1) }, { birth_date: utcDate(1) }],
  ];
  await Promise.all(
    accepted.map(async ([label, values, expected]) => {
      const response = await api("POST", "/api/dogs", { body: { id: randomUUID(), ...values } });
      checkApi(`${label} is accepted`, response, 201, ({ dog }) =>
        Object.entries(expected).every(([field, value]) => dog[field] === value),
      );
    }),
  );

  const id = randomUUID();
  const body = { id, name: "Ada", owner_id: unrelated.id, version: 7 };
  checkApi("owner_id and version in a create are ignored", await api("POST", "/api/dogs", { body }), 201);
  checkRows("API: the created dog has the real owner and version 1", await readDog(owner.client, id), (rows) => {
    return rows.length === 1 && rows[0].owner_id === owner.id && rows[0].version === 1;
  });
}

async function checkApiRejected(api, owner, dog) {
  const rejected = [
    ["a missing name", { name: undefined }, "name", "required"],
    ["a blank name", { name: " \t\n " }, "name", "required"],
    ["an 81-character name", { name: "Ł".repeat(81) }, "name", "too_long"],
    ["a name with U+0000", { name: "A\0a" }, "name", "invalid"],
    ["an 81-character breed", { breed: "Ł".repeat(81) }, "breed", "too_long"],
    ["30 February", { birth_date: "2023-02-30" }, "birth_date", "invalid"],
    ["a birth date before 1980", { birth_date: "1979-12-31" }, "birth_date", "too_early"],
    ["a birth date two days ahead", { birth_date: utcDate(2) }, "birth_date", "in_future"],
  ];
  const ids = [];
  const checkField = (name, response, field, code) =>
    checkApi(name, response, 422, ({ error }) => error?.code === "invalid" && error.fields?.[field] === code);
  const valid = editable(dog);

  await Promise.all(
    rejected.map(async ([label, values, field, code]) => {
      const id = randomUUID();
      ids.push(id);
      const created = await api("POST", "/api/dogs", { body: { id, ...valid, ...values } });
      checkField(`${label} is rejected on create`, created, field, code);
      const edited = await api("PATCH", dogPath(dog.id), { body: { version: dog.version, ...valid, ...values } });
      checkField(`${label} is rejected on edit`, edited, field, code);
    }),
  );

  const unusedId = randomUUID();
  ids.push(unusedId);
  const create = (options) => api("POST", "/api/dogs", options);
  const edit = (options) => api("PATCH", dogPath(dog.id), options);
  const version = dog.version;
  const createText = JSON.stringify({ id: unusedId, ...valid });
  const editText = JSON.stringify({ version, ...valid, name: "Changed" });

  checkField("a malformed id is rejected on create", await create({ body: { id: "1", ...valid } }), "id", "invalid");
  checkField("an edit without a version is rejected", await edit({ body: valid }), "version", "required");
  checkField("an edit without a breed is rejected", await edit({ body: { version, name: "A" } }), "breed", "required");
  checkApiError("a text create is refused", await create({ body: createText, type: "text/plain" }), 415, "not_json");
  checkApiError("a text edit is refused", await edit({ body: editText, type: "text/plain" }), 415, "not_json");
  checkApiError("a malformed JSON create is refused", await create({ body: "{" }), 415, "not_json");

  await checkNotCreated("API: rejected creates store nothing", owner, ids);
  await checkUnchanged("API: the dog is unchanged after rejected edits", owner, dog);
}

async function checkApiEdits(api, owner, dog) {
  const edit = (name) => api("PATCH", dogPath(dog.id), { body: { ...editable(dog), name, version: dog.version } });

  // Both edits start from the same version, so exactly one may win.
  const responses = await Promise.all([edit("Luna"), edit("Saba")]);
  const [saved, refused] = responses.sort((a, b) => a.status - b.status);
  const next = dog.version + 1;
  checkApi("one of two simultaneous edits is saved", saved, 200, (json) => json.dog?.version === next);
  checkApi("the other edit gets the current dog", refused, 409, ({ error, dog: current }) => {
    return error?.code === "conflict" && JSON.stringify(current) === JSON.stringify(saved.json?.dog);
  });

  const { data } = await readDog(owner.client, dog.id);
  if (data?.length !== 1) throw new Error("Without the edited dog the remaining API checks prove nothing.");
  checkApi("a stale edit gets the current dog", await edit("Changed"), 409, ({ error, dog: current }) => {
    return error?.code === "conflict" && current?.version === next && current.name === data[0].name;
  });
  await checkUnchanged("API: the dog is unchanged after a stale edit", owner, data[0]);

  for (const [label, id] of [
    ["unknown", randomUUID()],
    ["malformed", "not-a-uuid"],
  ]) {
    const body = { ...editable(dog), version: 1 };
    checkApiError(`editing an ${label} id is not found`, await api("PATCH", dogPath(id), { body }), 404, "not_found");
    checkApiError(`removing an ${label} id is not found`, await api("DELETE", dogPath(id)), 404, "not_found");
  }
  return data[0];
}

async function checkApiList(api, owner, dog) {
  const response = await api("GET", "/api/dogs");
  checkApi("owner lists their account and dogs", response, 200, ({ account, dogs }) => {
    return account?.id === owner.id && account.email === owner.email && dogs?.some(({ id }) => id === dog.id);
  });
  checkApi("dogs are listed in Polish order", response, 200, ({ dogs }) => {
    const names = dogs.map(({ name }) => name).filter((name) => ["Lord", "Łatka", "Zorro"].includes(name));
    return names.join() === "Lord,Łatka,Zorro";
  });
}

async function checkApiUnrelatedAccount(api, owner, unrelated, dog) {
  const body = { ...editable(dog), name: "Changed", version: dog.version };
  checkApi("unrelated account lists only its own dogs", await api("GET", "/api/dogs"), 200, ({ account, dogs }) => {
    return account?.id === unrelated.id && Array.isArray(dogs) && !dogs.some(({ id }) => id === dog.id);
  });
  checkApiError(
    "unrelated account cannot edit the dog",
    await api("PATCH", dogPath(dog.id), { body }),
    404,
    "not_found",
  );
  await checkUnchanged("API: the dog is unchanged after the unrelated edit", owner, dog);
  checkApiError("unrelated account cannot remove the dog", await api("DELETE", dogPath(dog.id)), 404, "not_found");
  await checkUnchanged("API: the dog still exists after the unrelated removal", owner, dog);
  // Sending the dog's exact values must not be mistaken for a repeated create.
  checkApiError(
    "unrelated account cannot reuse the dog's id",
    await api("POST", "/api/dogs", { body: { id: dog.id, ...editable(dog) } }),
    409,
    "id_taken",
  );
  await checkUnchanged("API: the dog is unchanged after the unrelated create", owner, dog);
}

async function checkApiAnonymousVisitor(api, owner, dog) {
  const id = randomUUID();
  const changed = { ...editable(dog), name: "Changed" };
  const denied = (name, response) =>
    checkApiError(`anonymous visitor cannot ${name}`, response, 401, "unauthenticated");

  denied("list dogs", await api("GET", "/api/dogs"));
  denied("create a dog", await api("POST", "/api/dogs", { body: { id, ...changed } }));
  await checkNotCreated("API: the anonymous create stores nothing", owner, [id]);
  denied("edit the dog", await api("PATCH", dogPath(dog.id), { body: { ...changed, version: dog.version } }));
  await checkUnchanged("API: the dog is unchanged after the anonymous edit", owner, dog);
  denied("remove the dog", await api("DELETE", dogPath(dog.id)));
  await checkUnchanged("API: the dog still exists after the anonymous removal", owner, dog);
}

// Uses the owner's session, as a hostile page would. Astro refuses what a browser sends without asking first; JSON
// needs a preflight, which must not be approved.
async function checkApiCrossOrigin(api, owner, dog) {
  const from = "https://attacker.example";
  const id = randomUUID();
  const text = { from, type: "text/plain" };
  const checkStatus = (name, { status }) => check(`API: ${name}`, status === 403, status);

  const create = JSON.stringify({ id, ...editable(dog) });
  checkStatus("a cross-origin create is refused", await api("POST", "/api/dogs", { ...text, body: create }));
  await checkNotCreated("API: the cross-origin create stores nothing", owner, [id]);
  const edit = JSON.stringify({ ...editable(dog), name: "Changed", version: dog.version });
  checkStatus("a cross-origin edit is refused", await api("PATCH", dogPath(dog.id), { ...text, body: edit }));
  checkStatus("a cross-origin removal is refused", await api("DELETE", dogPath(dog.id), { from }));

  for (const path of ["/api/dogs", dogPath(dog.id)]) {
    const { headers } = await api("OPTIONS", path, { from });
    const allowed = headers.get("access-control-allow-origin");
    check(`API: a preflight for ${path.replace(dog.id, ":id")} is not approved`, allowed === null, allowed);
  }
  await checkUnchanged("API: the dog is unchanged after cross-origin writes", owner, dog);
}

async function checkApiRemoval(api, owner, dog) {
  checkApi("owner removes the dog", await api("DELETE", dogPath(dog.id)), 204);
  checkRows("API: the removed dog is gone", await readDog(owner.client, dog.id), (rows) => rows.length === 0);
  checkApiError("removing it again is not found", await api("DELETE", dogPath(dog.id)), 404, "not_found");
}

async function checkAppRoutes(baseUrl, owner, unrelated) {
  const [ownerApi, unrelatedApi] = await Promise.all([owner, unrelated].map((user) => signInToApp(baseUrl, user)));

  const created = await checkApiCreate(ownerApi, owner);
  await Promise.all([
    checkApiAccepted(ownerApi, owner, unrelated),
    checkApiRejected(ownerApi, owner, created),
    checkApiAnonymousVisitor(connectToApp(baseUrl), owner, created),
  ]);
  const dog = await checkApiEdits(ownerApi, owner, created);
  await checkApiList(ownerApi, owner, dog);
  await checkApiUnrelatedAccount(unrelatedApi, owner, unrelated, dog);
  await checkApiCrossOrigin(ownerApi, owner, dog);
  await checkApiRemoval(ownerApi, owner, dog);
  await checkVaccinationRoutes(
    { owner: ownerApi, unrelated: unrelatedApi, anonymous: connectToApp(baseUrl) },
    owner,
    unrelated,
  );
}

async function removeTestDogs(accounts) {
  for (const { client, id } of accounts) {
    const { error } = await dogsOf(client).delete().eq("owner_id", id);
    if (error) check("test dogs are cleaned up", false, error.message);
  }
}

async function main() {
  const config = readConfig();
  const accounts = [];
  try {
    const owner = await signUp(config, "owner");
    accounts.push(owner);
    const unrelated = await signUp(config, "unrelated");
    accounts.push(unrelated);

    const dog = await checkOwnerWrites(owner);
    await checkLimits(owner, dog);
    await checkProtectedColumns(owner, unrelated, dog);
    await checkUnrelatedAccount(owner, unrelated, dog);
    await checkAnonymousVisitor(config, owner, dog);
    await checkOwnerRemoval(owner, dog);
    await checkVaccinations(config, owner, unrelated);

    if (config.baseUrl) await checkAppRoutes(config.baseUrl, owner, unrelated);
    else console.log("SKIP  API checks for dogs and vaccinations: BASE_URL is not set");
  } finally {
    await removeTestDogs(accounts);
  }
  const failed = failedChecks();
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll access checks passed");
}

try {
  await main();
  process.exitCode = failedChecks() ? 1 : 0;
} catch (error) {
  console.error(`ERROR  ${error.message}`);
  process.exitCode = 1;
}
