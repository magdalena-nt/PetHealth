// Access test: proves the database lets only the owner read or change a dog.
// Local Supabase only. Run with `npm run test:access`; variables set in the shell take precedence over .env.
// Each run leaves two disposable accounts behind, because deleting accounts needs a service-role key.

import { randomUUID } from "node:crypto";
import { URL, fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const PERMISSION_DENIED = "42501";
const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";

let failed = 0;

function check(name, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed++;
    console.log(`      received ${detail}`);
  }
}

function describe({ status, error, data }) {
  return error ? `${status} ${error.code ?? "(no code)"} ${error.message}` : `${status} ${JSON.stringify(data)}`;
}

function checkRows(name, result, matches) {
  check(name, !result.error && Array.isArray(result.data) && matches(result.data), describe(result));
}

function checkError(name, result, code) {
  check(name, result.error?.code === code, describe(result));
}

// RLS violations share this code but have another message; here the missing grant itself must be the reason.
function checkNoGrant(name, result) {
  const denied = result.error?.code === PERMISSION_DENIED && result.error.message.startsWith("permission denied");
  check(name, denied, describe(result));
}

function loadEnvFile() {
  try {
    // Does not replace variables that are already set.
    process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function requireLoopback(name, value) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    throw new Error(`${name} must be an http(s) URL of a local service.`);
  }
  // The parser normalizes IPv4 addresses to four decimal parts.
  if (!/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(url.hostname)) {
    throw new Error(`${name} points to "${url.hostname}", which is not a loopback address. Refusing to run.`);
  }
}

function readConfig() {
  loadEnvFile();
  const { SUPABASE_URL, SUPABASE_KEY, BASE_URL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("SUPABASE_URL and SUPABASE_KEY must be set.");
  requireLoopback("SUPABASE_URL", SUPABASE_URL);
  if (BASE_URL) requireLoopback("BASE_URL", BASE_URL);
  return { url: SUPABASE_URL, key: SUPABASE_KEY };
}

function connect({ url, key }) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function signUp(config, label) {
  const client = connect(config);
  const { data, error } = await client.auth.signUp({
    email: `dogs-access-${label}-${randomUUID()}@example.com`,
    password: `Aa1!${randomUUID()}`,
  });
  if (error) throw new Error(`Could not create the ${label} account: ${error.message}`);
  if (!data.session) throw new Error(`The ${label} account has no session; local email confirmation must be off.`);
  return { client, id: data.user.id };
}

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
  } finally {
    await removeTestDogs(accounts);
  }
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll access checks passed");
}

try {
  await main();
} catch (error) {
  failed++;
  console.error(`ERROR  ${error.message}`);
}
process.exitCode = failed ? 1 : 0;
