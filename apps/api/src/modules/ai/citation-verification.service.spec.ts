import { Test } from '@nestjs/testing';
import { CitationVerificationService } from './citation-verification.service';
import { SupabaseService } from '../supabase/supabase.service';

describe('CitationVerificationService', () => {
  it('keeps a citation whose quote appears in the real row it references', async () => {
    const mockClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'd1', decision_summary: 'Whether to raise prices', tripwire: 'if churn spikes' } }),
            }),
          }),
        }),
      }),
    };
    const service = new CitationVerificationService({ client: mockClient } as unknown as SupabaseService);

    const result = await service.verifyCitations('user-1', [
      { entry_type: 'decision_entry', entry_id: 'd1', quote: 'raise prices' },
    ]);
    expect(result).toHaveLength(1);
  });

  it('drops a citation whose quote does not appear in the row', async () => {
    const mockClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'd1', decision_summary: 'Whether to raise prices', tripwire: null } }),
            }),
          }),
        }),
      }),
    };
    const service = new CitationVerificationService({ client: mockClient } as unknown as SupabaseService);

    const result = await service.verifyCitations('user-1', [
      { entry_type: 'decision_entry', entry_id: 'd1', quote: 'something never said' },
    ]);
    expect(result).toHaveLength(0);
  });

  it('drops a citation whose row does not exist or is not owned by the user', async () => {
    const mockClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        }),
      }),
    };
    const service = new CitationVerificationService({ client: mockClient } as unknown as SupabaseService);

    const result = await service.verifyCitations('user-1', [
      { entry_type: 'decision_entry', entry_id: 'does-not-exist', quote: 'anything' },
    ]);
    expect(result).toHaveLength(0);
  });

  it('drops a citation with an unrecognized entry_type', async () => {
    const service = new CitationVerificationService({} as unknown as SupabaseService);
    const result = await service.verifyCitations('user-1', [
      { entry_type: 'not_a_real_type', entry_id: 'x', quote: 'anything' },
    ]);
    expect(result).toHaveLength(0);
  });
});
