// Vaccination access checks, run by dogs-access.mjs with its two accounts: a vaccination is private to the owner of
// its dog, and the database refuses invalid values.

import { randomUUID } from "node:crypto";
import {
  CHECK_VIOLATION,
  NOT_NULL_VIOLATION,
  UNIQUE_VIOLATION,
  check,
  checkNoGrant,
  checkRlsRefusal,
  checkRows,
  connect,
  describe,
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
