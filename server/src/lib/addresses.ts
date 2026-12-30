// Where phones can reach the two websites. Production uses SITE_URL and PROVIDER_URL. Local work uses this computer's address on the Wi-Fi.
import { createSocket } from 'node:dgram';
import { config } from '../config.ts';

export const APPS = ['customer', 'provider', 'stall'] as const;
export type AppName = (typeof APPS)[number];

/** The address of the network card that leads to the internet. Connecting a UDP socket picks the card without sending anything. */
const lanAddress = () => new Promise<string>((done) => {
  const s = createSocket('udp4');
  const end = (a: string) => { try { s.close(); } catch { /* already closed */ } done(a); };
  s.once('error', () => end('localhost'));
  s.connect(53, '1.1.1.1', () => end(s.address().address));
});
export async function siteUrls(): Promise<Record<AppName, string>> {
  const lan = config.SITE_URL && config.PROVIDER_URL ? '' : await lanAddress();
  const customer = config.SITE_URL || `http://${lan}:${config.SITE_PORT}`;
  return { customer, stall: `${customer}/stallresto`, provider: config.PROVIDER_URL || `http://${lan}:${config.PROVIDER_PORT}` };
}
