import { json, unwrap } from "@/lib/api";
import type { Dog, DogFieldError, DogValues } from "@/lib/dogs";
import type { SupabaseServerClient } from "@/lib/supabase";

// Every column except owner_id, which clients never receive.
export const DOG_COLUMNS = "id, name, breed, birth_date, version, created_at, updated_at";

export type RequestFieldErrors = Partial<Record<keyof DogValues | "id" | "version", DogFieldError>>;

export function conflict(dog: Dog): Response {
  return json(409, { error: { code: "conflict" }, dog });
}

export async function findDog(supabase: SupabaseServerClient, id: string): Promise<Dog | null> {
  return unwrap(await supabase.from("dogs").select(DOG_COLUMNS).eq("id", id).maybeSingle());
}
