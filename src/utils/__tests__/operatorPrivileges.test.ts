import { describe, expect, it } from 'vitest';
import { privilegesFrom } from '@/hooks/useIsOperationTeam';

describe('privilegesFrom', () => {
  it('prefers the live profile over the token', () => {
    expect(privilegesFrom({ skipPayment: false, fixedEmail: true }, ['migration.skip-payment'])).toEqual({ skipPayment: false, fixedEmail: true });
  });

  it('falls back to the token permissions before the profile loads', () => {
    expect(privilegesFrom(undefined, ['migration.skip-payment', 'faq.read'])).toEqual({ skipPayment: true, fixedEmail: false });
    expect(privilegesFrom(null, ['migration.fixed-customer-email'])).toEqual({ skipPayment: false, fixedEmail: true });
  });

  it.each([[undefined], [null], ['migration.skip-payment'], [{}], [[]]])('gives nothing for token permissions %p', (perms) => {
    expect(privilegesFrom(undefined, perms)).toEqual({ skipPayment: false, fixedEmail: false });
  });

  it('ignores a malformed profile object', () => {
    expect(privilegesFrom({ skipPayment: 'yes', fixedEmail: 1 }, [])).toEqual({ skipPayment: false, fixedEmail: false });
  });
});
