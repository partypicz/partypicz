/**
 * Default of the `Secure` cookie flag when SECURE_COOKIES is not set.
 *
 * A browser drops Secure cookies received over plain HTTP, so an instance
 * served on a local address (PUBLIC_URL=http://192.168.1.20:3000) would lose
 * its guest and admin sessions. An `http://` PUBLIC_URL therefore turns the
 * flag off; unset or `https://` keeps the upstream default (on in production).
 */
export function defaultSecureCookies(env: { PUBLIC_URL?: string; NODE_ENV?: string }): boolean {
  if (/^http:\/\//i.test(env.PUBLIC_URL?.trim() ?? "")) return false;
  return env.NODE_ENV === "production";
}
