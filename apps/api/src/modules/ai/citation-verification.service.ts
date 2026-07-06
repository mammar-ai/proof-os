import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

export interface Citation {
  entry_type: string;
  entry_id: string;
  quote: string;
}

/** Which table each citable entry_type resolves against, and which of that row's own text columns the quote must appear in (case-insensitive substring match). */
const CITATION_SOURCES: Record<string, { table: string; textColumns: string[] }> = {
  checklist_run: { table: 'checklist_runs', textColumns: [] }, // checklist_runs itself has no free text; see Task 3's manifest builder, which cites the parent checklist's name instead
  habit_log: { table: 'habit_logs', textColumns: [] },
  metric_entry: { table: 'metric_entries', textColumns: [] },
  decision_entry: { table: 'decision_entries', textColumns: ['decision_summary', 'chosen_option', 'expected_outcome', 'tripwire'] },
  decision_review: { table: 'decision_reviews', textColumns: ['actual_outcome'] },
};

/**
 * "Model proposes, deterministic code verifies" -- the same pattern the M5
 * Receipts engine and M6's Comeback Protocol already used for "don't trust
 * a self-report or a model output, check the real row." A citation only
 * survives if its row exists, is owned by this user, AND the quoted text
 * actually appears in that row's own content -- not just that some row with
 * that id happens to exist.
 */
@Injectable()
export class CitationVerificationService {
  constructor(private readonly supabase: SupabaseService) {}

  async verifyCitations(userId: string, citations: Citation[]): Promise<Citation[]> {
    const verified: Citation[] = [];
    for (const citation of citations) {
      const source = CITATION_SOURCES[citation.entry_type];
      if (!source) continue;

      const { data } = await this.supabase.client
        .from(source.table)
        .select('*')
        .eq('id', citation.entry_id)
        .eq('user_id', userId)
        .maybeSingle();
      if (!data) continue;

      if (source.textColumns.length === 0) {
        // No free-text column on this table to match against (checklist_runs/
        // habit_logs/metric_entries are numeric/structured) -- existence and
        // ownership is the full check available for these entry_types.
        verified.push(citation);
        continue;
      }

      const haystack = source.textColumns
        .map((col) => (data as Record<string, unknown>)[col])
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (haystack.includes(citation.quote.toLowerCase())) {
        verified.push(citation);
      }
    }
    return verified;
  }
}
