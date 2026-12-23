import { type AuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";

const TOO_MANY_ATTEMPTS = "Zbyt wiele prób. Odczekaj kilka minut i spróbuj ponownie.";
const ACCOUNT_EXISTS = "Konto z tym adresem e-mail już istnieje. Zaloguj się.";
const CHECK_INPUT = "Sprawdź, czy adres e-mail i hasło są poprawne.";
const SIGN_UP_DISABLED = "Rejestracja jest obecnie wyłączona.";
const UNREACHABLE = "Nie udało się połączyć z usługą logowania. Spróbuj ponownie za chwilę.";
const UNEXPECTED = "Coś poszło nie tak. Spróbuj ponownie za chwilę.";

// A Map, because the code comes from the URL and could name an inherited object property.
const messages = new Map<string, string>([
  // Codes of this app
  ["not_configured", "Logowanie i rejestracja są chwilowo niedostępne."],
  ["unreachable", UNREACHABLE],
  // Codes of Supabase Auth
  ["invalid_credentials", "Nieprawidłowy adres e-mail lub hasło."],
  ["email_not_confirmed", "Najpierw potwierdź adres e-mail. Otwórz wiadomość, którą wysłaliśmy po rejestracji."],
  ["user_already_exists", ACCOUNT_EXISTS],
  ["email_exists", ACCOUNT_EXISTS],
  ["weak_password", "To hasło jest zbyt słabe. Wybierz dłuższe lub bardziej złożone."],
  ["email_address_invalid", "Tego adresu e-mail nie można użyć. Podaj inny."],
  ["email_address_not_authorized", "Tego adresu e-mail nie można użyć. Podaj inny."],
  ["validation_failed", CHECK_INPUT],
  ["bad_json", CHECK_INPUT],
  ["over_request_rate_limit", TOO_MANY_ATTEMPTS],
  ["over_email_send_rate_limit", TOO_MANY_ATTEMPTS],
  ["signup_disabled", SIGN_UP_DISABLED],
  ["email_provider_disabled", "Logowanie adresem e-mail jest obecnie wyłączone."],
  ["user_banned", "To konto jest zablokowane."],
  ["request_timeout", UNREACHABLE],
]);

/** The code to put in the `error` parameter of an auth page. */
export function authErrorCode(error: AuthError): string {
  if (isAuthRetryableFetchError(error)) return "unreachable";
  return error.code ?? "unexpected";
}

/** The Polish message for an `error` parameter. The parameter itself is never displayed. */
export function authErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return messages.get(code) ?? UNEXPECTED;
}
