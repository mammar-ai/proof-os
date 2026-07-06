import { describe, it, expect } from "vitest";
import { ARCHETYPE_TEMPLATE_RANKING, rankTemplatesForArchetype } from "../src/lib/archetype-personalization";

const TEMPLATES = [
  { slug: "morning-launch", name: "Morning Launch" },
  { slug: "pre-ship", name: "Pre-Ship" },
  { slug: "weekly-shutdown", name: "Weekly Shutdown" },
  { slug: "pre-decision", name: "Pre-Decision" },
];

describe("rankTemplatesForArchetype", () => {
  it("reorders templates to match a known archetype's ranking", () => {
    const archetype = "I'm confident in the room and wrong in the postmortem.";
    const ranked = rankTemplatesForArchetype(TEMPLATES, archetype);
    expect(ranked[0].slug).toBe(ARCHETYPE_TEMPLATE_RANKING[archetype][0]);
    expect(ranked.map((t) => t.slug).sort()).toEqual(TEMPLATES.map((t) => t.slug).sort());
  });

  it("returns templates unchanged for a custom free-text archetype with no match", () => {
    const ranked = rankTemplatesForArchetype(TEMPLATES, "I just wing it and hope for the best.");
    expect(ranked).toEqual(TEMPLATES);
  });

  it("returns templates unchanged when archetype is null", () => {
    const ranked = rankTemplatesForArchetype(TEMPLATES, null);
    expect(ranked).toEqual(TEMPLATES);
  });

  it("appends any template not named in a ranking, preserving its relative order", () => {
    const withExtra = [...TEMPLATES, { slug: "future-template", name: "Future" }];
    const archetype = "I start strong and fade by week 3.";
    const ranked = rankTemplatesForArchetype(withExtra, archetype);
    expect(ranked[ranked.length - 1].slug).toBe("future-template");
  });
});
