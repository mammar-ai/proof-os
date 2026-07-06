import { Injectable } from '@nestjs/common';
import { ConversationService } from './conversation.service';
import { DECISION_CAPTURE_JSON_SCHEMA, DecisionCaptureDraftSchema } from './decision-capture-schema';

const SYSTEM_PROMPT = `You are helping someone think through a real decision before they know the outcome. Probe thin answers ("what would make you wrong here?") and always elicit a tripwire -- an observable, falsifiable condition that would prove this decision wrong. Never suggest a confidence percentage yourself; ask them to state their own gut confidence 0-100. When you have decision_summary, chosen_option, expected_outcome, confidence_pct, a tripwire, and a review_due_date (a real future date), end your final message with the exact text [READY_TO_EXTRACT].`;

export type DecisionCaptureOutcome =
  | { ok: true; draft: unknown }
  | { ok: false; kind: 'no_key' | 'refusal' | 'schema' | 'provider_error'; message: string };

@Injectable()
export class DecisionCaptureInterviewService {
  constructor(private readonly conversation: ConversationService) {}

  async startInterview(userId: string) {
    return this.conversation.startSession(userId, 'decision_capture');
  }

  async sendTurn(sessionId: string, userId: string, message: string) {
    return this.conversation.sendTurn(sessionId, userId, message, SYSTEM_PROMPT);
  }

  async completeInterview(sessionId: string, userId: string): Promise<DecisionCaptureOutcome> {
    const outcome = await this.conversation.completeAndExtract(sessionId, userId, DECISION_CAPTURE_JSON_SCHEMA);
    if (!outcome.ok) return outcome;

    const parsed = DecisionCaptureDraftSchema.safeParse(outcome.draft);
    if (!parsed.success) return { ok: false, kind: 'schema', message: 'Draft failed validation' };

    return { ok: true, draft: parsed.data };
  }
}
