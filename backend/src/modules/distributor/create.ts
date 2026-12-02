import { Config } from '../../config';
import { DigiKeyProvider } from './digikey';
import { MockProvider } from './mock';
import { NexarProvider } from './nexar';
import { DistributorProvider } from './provider';

/** The distributor picked by DISTRIBUTOR_PROVIDER. Fails at startup, not on the first search, if its keys are missing. */
export function createProvider(c: Config['distributor']): DistributorProvider {
  if (c.provider === 'digikey') {
    if (!c.digikeyClientId || !c.digikeyClientSecret) throw new Error('DISTRIBUTOR_PROVIDER=digikey needs DIGIKEY_CLIENT_ID and DIGIKEY_CLIENT_SECRET');
    return new DigiKeyProvider(c.digikeyClientId, c.digikeyClientSecret);
  }
  if (c.provider === 'nexar') {
    if (!c.nexarClientId || !c.nexarClientSecret) throw new Error('DISTRIBUTOR_PROVIDER=nexar needs NEXAR_CLIENT_ID and NEXAR_CLIENT_SECRET');
    return new NexarProvider(c.nexarClientId, c.nexarClientSecret);
  }
  return new MockProvider();
}
