/** Reads REQUIRE_GUEST_NAME like the other switches: 1, true, yes or on (any case) turns it on; unset or anything else keeps upstream behaviour (guests may stay anonymous). */
export function parseRequireGuestName(value: string | undefined): boolean {
  return ["1", "true", "yes", "on"].includes(value?.trim().toLowerCase() ?? "");
}

/** With REQUIRE_GUEST_NAME on, a guest whose session has no (or a blank) name may not send anything yet. */
export function guestNameMissing(required: boolean, name: string | null | undefined): boolean {
  return required && !name?.trim();
}
