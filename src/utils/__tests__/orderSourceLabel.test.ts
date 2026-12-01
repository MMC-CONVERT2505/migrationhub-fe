import { describe, expect, it } from 'vitest';
import { orderSourceLabel } from '@/api/adminMigrations';

describe('orderSourceLabel', () => {
  it('claims the Xero App Store only when the tool said so', () => {
    expect(orderSourceLabel({ orderSource: 'APP_STORE' })).toBe('Migration tool');
    expect(orderSourceLabel({ orderSource: 'APP_STORE', externalDetails: { channel: 'xero_app_store' } })).toBe('Xero App Store');
    expect(orderSourceLabel({ orderSource: 'APP_STORE', externalDetails: { channel: 'website' } })).toBe('Tool · Website');
    expect(orderSourceLabel({ orderSource: 'APP_STORE', externalDetails: { channel: 'nonsense' } })).toBe('Migration tool');
  });

  it('never relabels a Hub order', () => {
    expect(orderSourceLabel({ orderSource: 'MIGRATION_HUB', externalDetails: { channel: 'direct' } })).toBe('MigrationHub');
  });
});
