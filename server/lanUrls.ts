import os from 'node:os';

type Interfaces = ReturnType<typeof os.networkInterfaces>;

/** Home and office networks first; VPN and other addresses last. */
function rank(address: string): number {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 2;
  return 3;
}

/** Base URLs under which phones and other devices in the network reach this server. */
export function lanBaseUrls(port: number, interfaces: Interfaces = os.networkInterfaces()): string[] {
  const addresses = Object.values(interfaces)
    .flatMap((entries) => entries ?? [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.'))
    .map((entry) => entry.address);
  return [...new Set(addresses)]
    .sort((a, b) => rank(a) - rank(b))
    .map((address) => `http://${address}:${port}`);
}
