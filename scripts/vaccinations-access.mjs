// Vaccination access checks, run by dogs-access.mjs with its two accounts: a vaccination is private to the owner of
// its dog, and the database and the app's API refuse invalid values.

import { randomUUID } from "node:crypto";
import {
  CHECK_VIOLATION,
  NOT_NULL_VIOLATION,
  UNIQUE_VIOLATION,
  check,
  checkApi,
  checkNoGrant,
  checkRlsRefusal,
  checkRows,
  connect,
  describe,
  utcDate,
} from "./access-helpers.mjs";

const TYPES = ["rabies", "core", "leptospirosis", "kennel_cough", "lyme", "other"];
const VALID = { type: "rabies", custom_name: null, given_on: "2026-03-01", next_due_on: "2027-03-01" };

const vaccinationsOf = (client) => client.from("vaccinations");
const readVaccination = (client, id) => vaccinationsOf(client).select().eq("id", id);
const none = (rows) => rows.length === 0;
const hasValues = (row, values) => Object.entries(values).every(([column, value]) => row?.[column] === value);

// The name in the message shows which rule refused the row, so one broken rule cannot hide behind another.
function checkRefusedBy(name, result, code, rule) {
  const refused = result.error?.code === code && result.error.message.includes(`"${rule}"`);
  check(name, refused, describe(result));
}

async function addDog({ client }, name, id = randomUUID()) {
  const { error } = await client.from("dogs").insert({ id, name });
  if (error) throw new Error(`Could not add a dog for the vaccination checks: ${error.message}`);
  return id;
}

async function checkUnchanged(name, owner, vaccination) {
  const result = await readVaccination(owner.client, vaccination.id);
  checkRows(name, result, (rows) => rows.length === 1 && JSON.stringify(rows[0]) === JSON.stringify(vaccination));
}

async function checkOwnerWrites(owner, dogId) {
  const id = randomUUID();
  const values = { id, dog_id: dogId, ...VALID };
  const created = await vaccinationsOf(owner.client).insert(values).select();
  checkRows(
    "owner adds a vaccination with a client-supplied id",
    created,
    ([row]) => hasValues(row, values) && row.version === 1,
  );
  if (!created.data?.length) throw new Error("Without the owner's vaccination the remaining checks prove nothing.");

  checkRows(
    "owner reads the vaccination",
    await readVaccination(owner.client, id),
    (rows) => rows.length === 1 && rows[0].id === id,
  );

  const changes = { type: "other", custom_name: "Babeszjoza", given_on: "2026-04-01", next_due_on: null };
  const edited = await vaccinationsOf(owner.client).update(changes).eq("id", id).select();
  checkRows(
    "owner edits the vaccination, which increments version and updated_at",
    edited,
    ([row]) =>
      hasValues(row, { id, dog_id: dogId, ...changes }) &&
      row.version === 2 &&
      row.created_at === created.data[0].created_at &&
      row.updated_at !== created.data[0].updated_at,
  );

  const again = await vaccinationsOf(owner.client).update(VALID).eq("id", id).select();
  checkRows("a second vaccination edit increments version again", again, ([row]) => row?.version === 3);
  if (!again.data?.length) throw new Error("Without the edited vaccination the remaining checks prove nothing.");
  return again.data[0];
}

async function checkAcceptedValues(owner, dogId) {
  const accepted = [
    ...TYPES.map((type) => [`type ${type}`, { type, custom_name: type === "other" ? "Babeszjoza" : null }]),
    ["an 80-character custom name", { type: "other", custom_name: "Ł".repeat(80) }],
    ["no next date", { next_due_on: null }],
    ["a next date one day after the given date", { next_due_on: "2026-03-02" }],
  ];
  const id = randomUUID();
  const { error } = await vaccinationsOf(owner.client).insert({ id, dog_id: dogId, ...VALID });
  if (error) throw new Error(`Could not add a vaccination to edit: ${error.message}`);

  for (const [label, changes] of accepted) {
    const values = { ...VALID, ...changes };
    const matches = (rows) => rows.length === 1 && hasValues(rows[0], values);
    const created = await vaccinationsOf(owner.client)
      .insert({ dog_id: dogId, ...values })
      .select();
    checkRows(`${label} is accepted on create`, created, matches);
    const edited = await vaccinationsOf(owner.client).update(values).eq("id", id).select();
    checkRows(`${label} is accepted on edit`, edited, matches);
  }
}

async function checkRejectedValues(owner, vaccination) {
  const nameRule = "vaccinations_custom_name_only_for_other";
  const dateRule = "vaccinations_next_due_after_given";
  const rejected = [
    ["an unknown type", { type: "flu" }, CHECK_VIOLATION, "vaccinations_type_known"],
    ["a null type", { type: null }, NOT_NULL_VIOLATION, "type"],
    ["type other without a name", { type: "other" }, CHECK_VIOLATION, nameRule],
    ["type other with an empty name", { type: "other", custom_name: "" }, CHECK_VIOLATION, nameRule],
    ["type other with a blank name", { type: "other", custom_name: " \t\n " }, CHECK_VIOLATION, nameRule],
    ["an 81-character custom name", { type: "other", custom_name: "Ł".repeat(81) }, CHECK_VIOLATION, nameRule],
    ...TYPES.filter((type) => type !== "other").map((type) => [
      `a custom name on type ${type}`,
      { type, custom_name: "Babeszjoza" },
      CHECK_VIOLATION,
      nameRule,
    ]),
    ["an empty custom name on type rabies", { custom_name: "" }, CHECK_VIOLATION, nameRule],
    ["a null given date", { given_on: null }, NOT_NULL_VIOLATION, "given_on"],
    ["a next date equal to the given date", { next_due_on: VALID.given_on }, CHECK_VIOLATION, dateRule],
    ["a next date before the given date", { next_due_on: "2026-02-28" }, CHECK_VIOLATION, dateRule],
  ];
  const ids = [];
  for (const [label, changes, code, rule] of rejected) {
    const id = randomUUID();
    ids.push(id);
    const values = { ...VALID, ...changes };
    const created = await vaccinationsOf(owner.client)
      .insert({ id, dog_id: vaccination.dog_id, ...values })
      .select();
    checkRefusedBy(`${label} is rejected on create`, created, code, rule);
    const edited = await vaccinationsOf(owner.client).update(values).eq("id", vaccination.id).select();
    checkRefusedBy(`${label} is rejected on edit`, edited, code, rule);
  }
  checkRows("rejected creates store no vaccination", await vaccinationsOf(owner.client).select().in("id", ids), none);
  await checkUnchanged("the vaccination is unchanged after rejected edits", owner, vaccination);
}

async function checkProtectedColumns(owner, vaccination) {
  const id = randomUUID();
  const values = { id, dog_id: vaccination.dog_id, ...VALID, version: 7 };
  checkNoGrant(
    "owner cannot set version when adding a vaccination",
    await vaccinationsOf(owner.client).insert(values).select(),
  );
  checkRows("the vaccination with a version is not stored", await readVaccination(owner.client, id), none);

  // Another dog of the same owner, so that only the missing grant can refuse the move.
  const otherDogId = await addDog(owner, "Saba");
  const updates = [
    ["version", { version: 7 }],
    ["dog_id", { dog_id: otherDogId }],
    ["id", { id: randomUUID() }],
  ];
  for (const [label, changes] of updates) {
    const result = await vaccinationsOf(owner.client).update(changes).eq("id", vaccination.id).select();
    checkNoGrant(`owner cannot set ${label} when editing a vaccination`, result);
  }
  await checkUnchanged("the vaccination is unchanged after the rejected owner writes", owner, vaccination);
}

// RLS hides other accounts' rows, so denied reads, edits and removals succeed with no rows.
async function checkUnrelatedAccount(owner, unrelated, vaccination) {
  const { client } = unrelated;
  const ownDogId = await addDog(unrelated, "Figa");
  const own = await vaccinationsOf(client)
    .insert({ dog_id: ownDogId, ...VALID })
    .select();
  checkRows("unrelated account can vaccinate its own dog", own, (rows) => rows[0]?.dog_id === ownDogId);
  checkRows(
    "unrelated account lists only its own vaccinations",
    await vaccinationsOf(client).select(),
    (rows) => rows.length === 1 && rows[0].id === own.data?.[0]?.id,
  );

  checkRows("unrelated account cannot read the known vaccination", await readVaccination(client, vaccination.id), none);
  checkRows(
    "unrelated account cannot read vaccinations by the known dog",
    await vaccinationsOf(client).select().eq("dog_id", vaccination.dog_id),
    none,
  );
  checkRows(
    "unrelated account cannot edit the known vaccination",
    await vaccinationsOf(client).update({ given_on: "2026-01-01" }).eq("id", vaccination.id).select(),
    none,
  );
  await checkUnchanged("the vaccination is unchanged after the unrelated edit", owner, vaccination);
  checkRows(
    "unrelated account cannot remove the known vaccination",
    await vaccinationsOf(client).delete().eq("id", vaccination.id).select(),
    none,
  );
  await checkUnchanged("the vaccination still exists after the unrelated removal", owner, vaccination);

  // Without .select(), so that the insert policy alone must refuse the row, not the policy for reading it back.
  const id = randomUUID();
  checkRlsRefusal(
    "unrelated account cannot add a vaccination to the known dog",
    await vaccinationsOf(client).insert({ id, dog_id: vaccination.dog_id, ...VALID }),
  );
  checkRows("the unrelated vaccination is not stored", await readVaccination(owner.client, id), none);
  checkNoGrant(
    "unrelated account cannot move its vaccination to the known dog",
    await vaccinationsOf(client).update({ dog_id: vaccination.dog_id }).eq("dog_id", ownDogId),
  );
  checkNoGrant(
    "unrelated account cannot move the known vaccination to its own dog",
    await vaccinationsOf(client).update({ dog_id: ownDogId }).eq("id", vaccination.id),
  );
  const reused = await vaccinationsOf(client)
    .insert({ id: vaccination.id, dog_id: ownDogId, ...VALID })
    .select();
  checkRefusedBy(
    "unrelated account cannot reuse the known vaccination's id",
    reused,
    UNIQUE_VIOLATION,
    "vaccinations_pkey",
  );
  await checkUnchanged("the vaccination is unchanged after all unrelated writes", owner, vaccination);
}

async function checkAnonymousVisitor(config, owner, vaccination) {
  const client = connect(config);
  const id = randomUUID();
  checkNoGrant("anonymous visitor cannot read the known vaccination", await readVaccination(client, vaccination.id));
  checkNoGrant(
    "anonymous visitor cannot add a vaccination to the known dog",
    await vaccinationsOf(client).insert({ id, dog_id: vaccination.dog_id, ...VALID }),
  );
  checkRows("the anonymous vaccination is not stored", await readVaccination(owner.client, id), none);
  checkNoGrant(
    "anonymous visitor cannot edit the known vaccination",
    await vaccinationsOf(client).update({ given_on: "2026-01-01" }).eq("id", vaccination.id),
  );
  checkNoGrant(
    "anonymous visitor cannot remove the known vaccination",
    await vaccinationsOf(client).delete().eq("id", vaccination.id),
  );
  await checkUnchanged("the vaccination is unchanged after the anonymous writes", owner, vaccination);
}

async function checkOwnerRemoval(owner, vaccination) {
  const removed = await vaccinationsOf(owner.client).delete().eq("id", vaccination.id).select();
  checkRows("owner removes the vaccination", removed, (rows) => rows.length === 1 && rows[0].id === vaccination.id);
  checkRows("the removed vaccination is gone", await readVaccination(owner.client, vaccination.id), none);
}

async function checkDogRemoval(owner) {
  const dogId = await addDog(owner, "Reks");
  const id = randomUUID();
  const added = await vaccinationsOf(owner.client)
    .insert({ id, dog_id: dogId, ...VALID })
    .select();
  checkRows("a dog to be removed has a vaccination", added, (rows) => rows.length === 1);

  const removed = await owner.client.from("dogs").delete().eq("id", dogId).select();
  checkRows("owner removes a dog that has a vaccination", removed, (rows) => rows.length === 1);

  // The policies would hide a vaccination left without its dog, so an empty read alone would prove nothing. With the
  // dog's id in use again, a leftover would be visible.
  await addDog(owner, "Reks", dogId);
  const left = await vaccinationsOf(owner.client).select().eq("dog_id", dogId);
  checkRows("removing a dog removes its vaccinations", left, none);
}

export async function checkVaccinations(config, owner, unrelated) {
  const dogId = await addDog(owner, "Azor");
  const vaccination = await checkOwnerWrites(owner, dogId);
  await checkAcceptedValues(owner, dogId);
  await checkRejectedValues(owner, vaccination);
  await checkProtectedColumns(owner, vaccination);
  await checkUnrelatedAccount(owner, unrelated, vaccination);
  await checkAnonymousVisitor(config, owner, vaccination);
  await checkOwnerRemoval(owner, vaccination);
  await checkDogRemoval(owner);
}

const ROUTE = "/api/vaccinations";
const pathOf = (id) => `${ROUTE}/${id}`;
const editable = ({ type, custom_name, given_on, next_due_on }) => ({ type, custom_name, given_on, next_due_on });
const idsOf = (rows) => rows.map(({ id }) => id).sort();

// Compares the whole body, so that an error cannot carry anything else, such as somebody's entry.
function checkApiError(name, response, status, code) {
  checkApi(name, response, status, (json) => JSON.stringify(json) === JSON.stringify({ error: { code } }));
}

function checkApiField(name, response, field, code) {
  checkApi(name, response, 422, ({ error }) => error?.code === "invalid" && error.fields?.[field] === code);
}

const isConflictWith = (values) => (json) =>
  json.error?.code === "conflict" && Boolean(json.vaccination) && hasValues(json.vaccination, values);

async function checkNotStored(name, { client }, ids) {
  checkRows(name, await vaccinationsOf(client).select().in("id", ids), none);
}

async function checkApiCreate(api, owner, dogId, otherDogId) {
  const id = randomUUID();
  const body = { id, dog_id: dogId, ...VALID };
  const create = (changes) => api("POST", ROUTE, { body: { ...body, ...changes } });
  const isCreated = ({ vaccination }) => hasValues(vaccination, { ...body, version: 1 });

  checkApi("owner adds a vaccination", await create(), 201, isCreated);
  const { data } = await readVaccination(owner.client, id);
  if (data?.length !== 1) throw new Error("Without the owner's vaccination the remaining API checks prove nothing.");

  checkApi("repeating the vaccination returns it", await create(), 200, isCreated);
  checkApi(
    "repeating the vaccination with uppercase ids returns it",
    await create({ id: id.toUpperCase(), dog_id: dogId.toUpperCase() }),
    200,
    isCreated,
  );
  const different = [
    ["type", { type: "core" }],
    ["name", { type: "other", custom_name: "Babeszjoza" }],
    ["given date", { given_on: "2026-02-28" }],
    ["next date", { next_due_on: null }],
    ["dog", { dog_id: otherDogId }],
  ];
  for (const [label, changes] of different) {
    const response = await create(changes);
    checkApi(`reusing the id with another ${label} returns the current entry`, response, 409, isConflictWith(data[0]));
  }
  // By dog, because a search by id could never find a second entry.
  const stored = await vaccinationsOf(owner.client).select().in("dog_id", [dogId, otherDogId]);
  checkRows("API: repeated creates leave exactly one unchanged vaccination", stored, (rows) => {
    return rows.length === 1 && JSON.stringify(rows[0]) === JSON.stringify(data[0]);
  });
  return data[0];
}

async function checkApiDogNotFound(api, owner, unrelated, unrelatedDogId) {
  const ids = [randomUUID(), randomUUID()];
  const create = (id, dogId) => api("POST", ROUTE, { body: { id, dog_id: dogId, ...VALID } });
  const unknown = await create(ids[0], randomUUID());
  const foreign = await create(ids[1], unrelatedDogId);
  checkApiError("a vaccination for an unknown dog is refused", unknown, 404, "dog_not_found");
  checkApiError("a vaccination for another account's dog is refused", foreign, 404, "dog_not_found");
  check(
    "API: both refusals are the same response",
    unknown.status === foreign.status && unknown.text === foreign.text,
    `${unknown.status} ${unknown.text} and ${foreign.status} ${foreign.text}`,
  );
  await checkNotStored("API: the owner sees no vaccination for a refused dog", owner, ids);
  await checkNotStored("API: the other account's dog gets no vaccination", unrelated, ids);
}

async function checkApiAccepted(api, owner, dogId) {
  const today = utcDate(1);
  const accepted = [
    ...TYPES.map((type) => [`type ${type}`, { type, custom_name: type === "other" ? "Babeszjoza" : null }, {}]),
    ["a name with surrounding spaces", { type: "other", custom_name: " Angina " }, { custom_name: "Angina" }],
    ["80 characters outside the basic plane", { type: "other", custom_name: "🐕".repeat(80) }, {}],
    ["empty optional fields", { custom_name: " ", next_due_on: "" }, { custom_name: null, next_due_on: null }],
    ["today in Poland just after midnight", { given_on: today, next_due_on: null }, {}],
    ["the earliest given date", { given_on: "1980-01-01", next_due_on: null }, {}],
    ["a next date 10 years later", { next_due_on: "2036-03-01" }, {}],
    ["a next date 10 years after 29 February", { given_on: "2024-02-29", next_due_on: "2034-02-28" }, {}],
  ];
  const editedId = randomUUID();
  const { error } = await vaccinationsOf(owner.client).insert({ id: editedId, dog_id: dogId, ...VALID });
  if (error) throw new Error(`Could not add a vaccination to edit: ${error.message}`);

  let version = 1;
  for (const [label, changes, stored] of accepted) {
    const values = { ...VALID, ...changes };
    const matches = ({ vaccination }) => hasValues(vaccination, { ...values, ...stored });
    const created = await api("POST", ROUTE, { body: { id: randomUUID(), dog_id: dogId, ...values } });
    checkApi(`${label} is accepted for a new vaccination`, created, 201, matches);
    const edited = await api("PATCH", pathOf(editedId), { body: { ...values, version } });
    checkApi(`${label} is accepted when editing a vaccination`, edited, 200, matches);
    version = edited.json?.vaccination?.version ?? version;
  }

  const id = randomUUID();
  const body = { id, dog_id: dogId, ...VALID, version: 7, created_at: "2000-01-01T00:00:00Z" };
  checkApi("protected fields in a new vaccination are ignored", await api("POST", ROUTE, { body }), 201);
  checkRows("API: the new entry has version 1 and a real date", await readVaccination(owner.client, id), (rows) => {
    return rows.length === 1 && rows[0].version === 1 && !rows[0].created_at.startsWith("2000");
  });
}

async function checkApiRejected(api, owner, vaccination) {
  const other = { type: "other" };
  const rejected = [
    ["a missing type", { type: undefined }, "type", "required"],
    ["an unknown type", { type: "flu" }, "type", "invalid"],
    ["an inherited property as a type", { type: "constructor" }, "type", "invalid"],
    ["type other with a null name", { ...other, custom_name: null }, "custom_name", "required"],
    ["type other with a blank name", { ...other, custom_name: " \t\n " }, "custom_name", "required"],
    ["an 81-character name", { ...other, custom_name: "Ł".repeat(81) }, "custom_name", "too_long"],
    ["a name with U+0000", { ...other, custom_name: "A\0a" }, "custom_name", "invalid"],
    ["a name on type rabies", { custom_name: "Babeszjoza" }, "custom_name", "invalid"],
    ["a missing given date", { given_on: undefined }, "given_on", "required"],
    ["30 February", { given_on: "2023-02-30" }, "given_on", "invalid"],
    ["a given date before 1980", { given_on: "1979-12-31" }, "given_on", "too_early"],
    ["a given date two days ahead", { given_on: utcDate(2), next_due_on: null }, "given_on", "in_future"],
    ["a malformed next date", { next_due_on: "2027-3-1" }, "next_due_on", "invalid"],
    ["a next date equal to the given date", { next_due_on: VALID.given_on }, "next_due_on", "not_after_given"],
    ["a next date before the given date", { next_due_on: "2026-02-28" }, "next_due_on", "not_after_given"],
    ["a next date over 10 years later", { next_due_on: "2036-03-02" }, "next_due_on", "too_late"],
    [
      "a next date over 10 years after 29 February",
      { given_on: "2024-02-29", next_due_on: "2034-03-01" },
      "next_due_on",
      "too_late",
    ],
  ];
  const { dog_id, version } = vaccination;
  const ids = [];
  await Promise.all(
    rejected.map(async ([label, changes, field, code]) => {
      const id = randomUUID();
      ids.push(id);
      const values = { ...VALID, ...changes };
      const created = await api("POST", ROUTE, { body: { id, dog_id, ...values } });
      checkApiField(`${label} is rejected for a new vaccination`, created, field, code);
      const edited = await api("PATCH", pathOf(vaccination.id), { body: { version, ...values } });
      checkApiField(`${label} is rejected when editing a vaccination`, edited, field, code);
    }),
  );

  const id = randomUUID();
  ids.push(id);
  const create = (options) => api("POST", ROUTE, options);
  const edit = (options) => api("PATCH", pathOf(vaccination.id), options);
  const creates = [
    ["a missing id", { dog_id, ...VALID }, "id", "required"],
    ["a malformed id", { id: "1", dog_id, ...VALID }, "id", "invalid"],
    ["a missing dog", { id, ...VALID }, "dog_id", "required"],
    ["a malformed dog id", { id, dog_id: "1", ...VALID }, "dog_id", "invalid"],
  ];
  for (const [label, body, field, code] of creates) {
    checkApiField(`${label} is rejected for a new vaccination`, await create({ body }), field, code);
  }

  // Another given date, so that an accepted edit would show in the stored entry.
  const changed = { ...VALID, given_on: "2026-01-01" };
  for (const field of ["version", "custom_name", "next_due_on"]) {
    const body = { version, ...changed, [field]: undefined };
    checkApiField(`a vaccination edit without ${field} is rejected`, await edit({ body }), field, "required");
  }
  checkApiField(
    "a vaccination edit with a malformed version is rejected",
    await edit({ body: { ...changed, version: String(version) } }),
    "version",
    "invalid",
  );

  const text = { type: "text/plain" };
  const createText = JSON.stringify({ id, dog_id, ...VALID });
  const editText = JSON.stringify({ version, ...changed });
  checkApiError("a text vaccination is refused", await create({ ...text, body: createText }), 415, "not_json");
  checkApiError("a text vaccination edit is refused", await edit({ ...text, body: editText }), 415, "not_json");
  checkApiError("a malformed JSON vaccination is refused", await create({ body: "{" }), 415, "not_json");

  await checkNotStored("API: rejected creates store no vaccination", owner, ids);
  await checkUnchanged("API: the vaccination is unchanged after rejected edits", owner, vaccination);
}

async function checkApiEdits(api, owner, vaccination, otherDogId) {
  const path = pathOf(vaccination.id);
  const edit = (changes) =>
    api("PATCH", path, { body: { ...editable(vaccination), version: vaccination.version, ...changes } });

  // Both edits start from the same version, so exactly one may win. Neither may move the entry to another dog.
  const responses = await Promise.all([
    edit({ type: "other", custom_name: "Babeszjoza", dog_id: otherDogId }),
    edit({ given_on: "2026-02-01", next_due_on: null, dog_id: otherDogId }),
  ]);
  const [saved, refused] = responses.sort((a, b) => a.status - b.status);
  const next = vaccination.version + 1;
  checkApi("one of two simultaneous vaccination edits is saved for the same dog", saved, 200, (json) => {
    return hasValues(json.vaccination, { id: vaccination.id, dog_id: vaccination.dog_id, version: next });
  });
  checkApi("the other edit gets the current vaccination", refused, 409, ({ error, vaccination: current }) => {
    return error?.code === "conflict" && JSON.stringify(current) === JSON.stringify(saved.json?.vaccination);
  });

  const { data } = await readVaccination(owner.client, vaccination.id);
  if (data?.length !== 1) throw new Error("Without the edited vaccination the remaining API checks prove nothing.");
  const stale = await edit({ given_on: "2026-01-01" });
  checkApi("a stale edit gets the current vaccination", stale, 409, isConflictWith(data[0]));
  await checkUnchanged("API: the vaccination is unchanged after a stale edit", owner, data[0]);

  for (const [label, id] of [
    ["unknown", randomUUID()],
    ["malformed", "not-a-uuid"],
  ]) {
    const edited = await api("PATCH", pathOf(id), { body: { ...VALID, version: 1 } });
    checkApiError(`editing a vaccination with an ${label} id is not found`, edited, 404, "not_found");
    const removed = await api("DELETE", pathOf(id));
    checkApiError(`removing a vaccination with an ${label} id is not found`, removed, 404, "not_found");
  }
  return data[0];
}

async function checkApiList(api, owner, vaccination) {
  const { data } = await vaccinationsOf(owner.client).select();
  const response = await api("GET", "/api/dogs");
  checkApi("owner lists every vaccination of their dogs", response, 200, ({ dogs, vaccinations }) => {
    const dogIds = idsOf(dogs);
    return (
      idsOf(vaccinations).join() === idsOf(data).join() && vaccinations.every(({ dog_id }) => dogIds.includes(dog_id))
    );
  });
  checkApi("the listed vaccination has the stored values", response, 200, ({ vaccinations }) => {
    return hasValues(
      vaccinations.find(({ id }) => id === vaccination.id),
      vaccination,
    );
  });
  checkApi("listed dogs do not contain their vaccinations", response, 200, ({ dogs }) => {
    return dogs.length > 0 && dogs.every((dog) => !("vaccinations" in dog));
  });
}

async function checkApiUnrelatedAccount(api, owner, unrelatedDogId, vaccination) {
  const id = randomUUID();
  const own = await api("POST", ROUTE, { body: { id, dog_id: unrelatedDogId, ...VALID } });
  checkApi("unrelated account adds a vaccination to its own dog", own, 201);
  const list = await api("GET", "/api/dogs");
  checkApi("unrelated account lists only its own vaccinations", list, 200, ({ dogs, vaccinations }) => {
    const dogIds = idsOf(dogs);
    return (
      vaccinations.some((row) => row.id === id) &&
      vaccinations.every((row) => row.id !== vaccination.id && dogIds.includes(row.dog_id))
    );
  });

  const body = { ...VALID, given_on: "2026-01-01", version: vaccination.version };
  const edited = await api("PATCH", pathOf(vaccination.id), { body });
  checkApiError("unrelated account cannot edit the vaccination", edited, 404, "not_found");
  await checkUnchanged("API: the vaccination is unchanged after the unrelated edit", owner, vaccination);
  const removed = await api("DELETE", pathOf(vaccination.id));
  checkApiError("unrelated account cannot remove the vaccination", removed, 404, "not_found");
  await checkUnchanged("API: the vaccination still exists after the unrelated removal", owner, vaccination);

  const newId = randomUUID();
  const added = await api("POST", ROUTE, { body: { id: newId, dog_id: vaccination.dog_id, ...VALID } });
  checkApiError("unrelated account cannot add a vaccination to the owner's dog", added, 404, "dog_not_found");
  await checkNotStored("API: the unrelated create stores nothing", owner, [newId]);
  // Sending the entry's exact values must not be mistaken for a repeated create.
  const values = editable(vaccination);
  const repeated = await api("POST", ROUTE, { body: { id: vaccination.id, dog_id: vaccination.dog_id, ...values } });
  checkApiError("unrelated account cannot repeat the owner's create", repeated, 404, "dog_not_found");
  const reused = await api("POST", ROUTE, { body: { id: vaccination.id, dog_id: unrelatedDogId, ...values } });
  checkApiError("unrelated account cannot reuse the vaccination's id", reused, 409, "id_taken");
  await checkUnchanged("API: the vaccination is unchanged after the unrelated creates", owner, vaccination);
}

async function checkApiAnonymousVisitor(api, owner, vaccination) {
  const id = randomUUID();
  const changed = { ...VALID, given_on: "2026-01-01" };
  const denied = (name, response) =>
    checkApiError(`anonymous visitor cannot ${name}`, response, 401, "unauthenticated");

  denied("add a vaccination", await api("POST", ROUTE, { body: { id, dog_id: vaccination.dog_id, ...changed } }));
  await checkNotStored("API: the anonymous create stores no vaccination", owner, [id]);
  const body = { ...changed, version: vaccination.version };
  denied("edit the vaccination", await api("PATCH", pathOf(vaccination.id), { body }));
  await checkUnchanged("API: the vaccination is unchanged after the anonymous edit", owner, vaccination);
  denied("remove the vaccination", await api("DELETE", pathOf(vaccination.id)));
  await checkUnchanged("API: the vaccination still exists after the anonymous removal", owner, vaccination);
}

// Uses the owner's session, as a hostile page would; see the same checks for dogs.
async function checkApiCrossOrigin(api, owner, vaccination) {
  const from = "https://attacker.example";
  const id = randomUUID();
  const path = pathOf(vaccination.id);
  const text = { from, type: "text/plain" };
  const changed = { ...VALID, given_on: "2026-01-01" };
  const checkStatus = (name, { status }) => check(`API: ${name}`, status === 403, status);

  const create = JSON.stringify({ id, dog_id: vaccination.dog_id, ...changed });
  checkStatus("a cross-origin vaccination is refused", await api("POST", ROUTE, { ...text, body: create }));
  await checkNotStored("API: the cross-origin create stores no vaccination", owner, [id]);
  const edit = JSON.stringify({ ...changed, version: vaccination.version });
  checkStatus("a cross-origin vaccination edit is refused", await api("PATCH", path, { ...text, body: edit }));
  checkStatus("a cross-origin vaccination removal is refused", await api("DELETE", path, { from }));

  for (const [label, target] of [
    [ROUTE, ROUTE],
    [pathOf(":id"), path],
  ]) {
    const { headers } = await api("OPTIONS", target, { from });
    const allowed = headers.get("access-control-allow-origin");
    check(`API: a preflight for ${label} is not approved`, allowed === null, allowed);
  }
  await checkUnchanged("API: the vaccination is unchanged after cross-origin writes", owner, vaccination);
}

async function checkApiRemoval(api, owner, vaccination) {
  const path = pathOf(vaccination.id);
  checkApi("owner removes the vaccination", await api("DELETE", path), 204);
  await checkNotStored("API: the removed vaccination is gone", owner, [vaccination.id]);
  checkApiError("removing the vaccination again is not found", await api("DELETE", path), 404, "not_found");
}

/** `apis` holds the app connections of the two accounts and of an anonymous visitor. */
export async function checkVaccinationRoutes(apis, owner, unrelated) {
  const dogId = await addDog(owner, "Burek");
  const otherDogId = await addDog(owner, "Reks");
  const unrelatedDogId = await addDog(unrelated, "Figa");

  const created = await checkApiCreate(apis.owner, owner, dogId, otherDogId);
  await checkApiDogNotFound(apis.owner, owner, unrelated, unrelatedDogId);
  await checkApiAccepted(apis.owner, owner, dogId);
  await checkApiRejected(apis.owner, owner, created);
  const vaccination = await checkApiEdits(apis.owner, owner, created, otherDogId);
  await checkApiList(apis.owner, owner, vaccination);
  await checkApiUnrelatedAccount(apis.unrelated, owner, unrelatedDogId, vaccination);
  await checkApiAnonymousVisitor(apis.anonymous, owner, vaccination);
  await checkApiCrossOrigin(apis.owner, owner, vaccination);
  await checkApiRemoval(apis.owner, owner, vaccination);
}
