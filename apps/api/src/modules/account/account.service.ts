import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

/** Every user-owned table with a user_id column, per proof-os-schema.sql -- kept in one place so export/delete can't silently drift out of sync with the schema. */
const USER_OWNED_TABLES = [
  'users',
  'user_settings',
  'checklists',
  'checklist_items',
  'checklist_runs',
  'habits',
  'habit_logs',
  'metric_definitions',
  'metric_entries',
  'decision_entries',
  'decision_reviews',
  'user_streaks',
  'rating_state',
  'rating_history',
  'ai_provider_configs',
  'ai_review_sessions',
  'weekly_reviews',
  'week_cards',
  'ai_insights',
  'receipts',
  'notification_outbox',
] as const;

@Injectable()
export class AccountService {
  constructor(private readonly supabase: SupabaseService) {}

  async exportData(userId: string): Promise<Record<string, unknown[]>> {
    const result: Record<string, unknown[]> = {};
    for (const table of USER_OWNED_TABLES) {
      result[table] = await this.fetchOwnedRows(table, userId);
    }
    return result;
  }

  /**
   * Two of USER_OWNED_TABLES have no direct user_id column -- checklist_items
   * only carries checklist_id, metric_entries only carries
   * metric_definition_id (confirmed live: querying either with
   * .eq('user_id', ...) fails with Postgres 42703, "column does not exist").
   * Every other table's export previously discarded query errors via
   * `data ?? []`, which is exactly this project's recurring bug shape
   * (see the .contains()/JSONB fix in the M5 completion notes) -- a real
   * failure reads as "no rows" instead of failing loudly. Fixed here by
   * routing the two indirect tables through their parent's id list, and by
   * throwing on any query error instead of swallowing it.
   */
  private async fetchOwnedRows(table: (typeof USER_OWNED_TABLES)[number], userId: string): Promise<unknown[]> {
    if (table === 'checklist_items') {
      return this.fetchViaParent('checklists', 'checklist_id', 'checklist_items', userId);
    }
    if (table === 'metric_entries') {
      return this.fetchViaParent('metric_definitions', 'metric_definition_id', 'metric_entries', userId);
    }

    const column = table === 'users' ? 'id' : 'user_id';
    const { data, error } = await this.supabase.client.from(table).select('*').eq(column, userId);
    if (error) throw new Error(`Export failed reading ${table}: ${error.message}`);
    return data ?? [];
  }

  private async fetchViaParent(
    parentTable: string,
    childForeignKeyColumn: string,
    childTable: string,
    userId: string,
  ): Promise<unknown[]> {
    const { data: parents, error: parentError } = await this.supabase.client
      .from(parentTable)
      .select('id')
      .eq('user_id', userId);
    if (parentError) throw new Error(`Export failed reading ${parentTable}: ${parentError.message}`);
    const parentIds = (parents ?? []).map((row: { id: string }) => row.id);
    if (parentIds.length === 0) return [];

    const { data, error } = await this.supabase.client.from(childTable).select('*').in(childForeignKeyColumn, parentIds);
    if (error) throw new Error(`Export failed reading ${childTable}: ${error.message}`);
    return data ?? [];
  }

  async deleteDecision(userId: string, decisionEntryId: string): Promise<{ ok: boolean; error?: string }> {
    const { error } = await this.supabase.client
      .from('decision_entries')
      .delete()
      .eq('id', decisionEntryId)
      .eq('user_id', userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  async deleteAccount(userId: string): Promise<{ ok: boolean; error?: string }> {
    const { error } = await this.supabase.client.auth.admin.deleteUser(userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }
}
