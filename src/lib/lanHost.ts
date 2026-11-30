/**
 * Hosts that are only reachable on the local network: loopback, private IPv4
 * ranges, link-local, and mDNS names (`*.local`). A port is ignored.
 * Such hosts are served over plain HTTP in practice (no certificate authority
 * issues certificates for them), so links built from them must use `http://`.
 */
export function isLocalNetworkHost(host: string): boolean {
  const name = host.trim().toLowerCase().replace(/:\d+$/, "");
  if (name === "localhost" || name.endsWith(".local")) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}
