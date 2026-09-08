import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { qaMaturityScoresSchema } from "./scorecard-taxonomy.js";

function scoreFixture(): z.input<typeof qaMaturityScoresSchema> {
  const score = { score: 70, label: "Beta" } as const;
  return {
    version: 1,
    process_version: 4,
    counts: { active_surfaces: 1, category_scores: 1 },
    rollups: {
      surface_average: { quality: score, completeness: score },
      category_average: { quality: score, completeness: score },
    },
    review: {
      status: "incomplete",
      counts: { total: 1, changed: 0, confirmed: 0, blocked: 0, not_reviewed: 1 },
    },
    surfaces: [
      {
        id: "fixture",
        name: "Fixture",
        family: "core",
        level: "beta",
        scores: { quality: score, completeness: score },
        categories: [
          {
            name: "Category",
            quality: score,
            completeness: score,
            lts: { supported: false, human_override: false },
          },
        ],
        lts: { supported_categories: 0, total_categories: 1, status: "none" },
      },
    ],
  };
}

describe("maturity score review provenance", () => {
  it("requires a review summary for process version 4", () => {
    const fixture = scoreFixture();
    delete fixture.review;

    const result = qaMaturityScoresSchema.safeParse(fixture);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ message: "process_version 4 requires score review provenance" }),
    );
  });

  it("derives not-reviewed categories instead of accepting a complete timestamp-only pass", () => {
    const fixture = scoreFixture();
    fixture.review!.status = "complete";
    fixture.review!.reviewed_at = "2026-09-08";
    fixture.review!.reviewed_ref = "openclaw@example";

    const result = qaMaturityScoresSchema.safeParse(fixture);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        message: "complete reviews cannot contain blocked or not-reviewed categories",
      }),
    );
  });

  it("accepts a complete evidence-backed category review", () => {
    const fixture = scoreFixture();
    fixture.review = {
      status: "complete",
      reviewed_at: "2026-09-08",
      reviewed_ref: "openclaw@example",
      counts: { total: 1, changed: 0, confirmed: 1, blocked: 0, not_reviewed: 0 },
    };
    fixture.surfaces[0]!.categories[0]!.review = {
      disposition: "confirmed",
      reviewed_at: "2026-09-08",
      reviewed_ref: "openclaw@example",
      evidence_refs: ["docs/example.md"],
      rationale: "The documented workflow and score remain aligned.",
    };

    expect(qaMaturityScoresSchema.safeParse(fixture).success).toBe(true);
  });

  it("rejects a root review date that is newer than every category review", () => {
    const fixture = scoreFixture();
    fixture.review = {
      status: "incomplete",
      reviewed_at: "2026-09-09",
      reviewed_ref: "openclaw@example",
      counts: { total: 1, changed: 1, confirmed: 0, blocked: 0, not_reviewed: 0 },
    };
    fixture.surfaces[0]!.categories[0]!.review = {
      disposition: "changed",
      reviewed_at: "2026-09-08",
      reviewed_ref: "openclaw@example",
      evidence_refs: ["docs/example.md"],
      rationale: "The score changed after reviewing the workflow.",
    };

    const result = qaMaturityScoresSchema.safeParse(fixture);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ message: "must equal latest category review date 2026-09-08" }),
    );
  });

  it("requires blocked reviews to cite evidence", () => {
    const fixture = scoreFixture();
    fixture.review = {
      status: "incomplete",
      reviewed_at: "2026-09-08",
      reviewed_ref: "openclaw@example",
      counts: { total: 1, changed: 0, confirmed: 0, blocked: 1, not_reviewed: 0 },
    };
    fixture.surfaces[0]!.categories[0]!.review = {
      disposition: "blocked",
      reviewed_at: "2026-09-08",
      reviewed_ref: "openclaw@example",
      rationale: "The required live evidence was unavailable.",
    };

    const result = qaMaturityScoresSchema.safeParse(fixture);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ message: "blocked reviews require evidence_refs" }),
    );
  });

  it("rejects incomplete status after every category is reviewed", () => {
    const fixture = scoreFixture();
    fixture.review = {
      status: "incomplete",
      reviewed_at: "2026-09-08",
      reviewed_ref: "openclaw@example",
      counts: { total: 1, changed: 0, confirmed: 1, blocked: 0, not_reviewed: 0 },
    };
    fixture.surfaces[0]!.categories[0]!.review = {
      disposition: "confirmed",
      reviewed_at: "2026-09-08",
      reviewed_ref: "openclaw@example",
      evidence_refs: ["docs/example.md"],
      rationale: "The documented workflow and score remain aligned.",
    };

    const result = qaMaturityScoresSchema.safeParse(fixture);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ message: "fully reviewed scorecards must use complete status" }),
    );
  });

  it("validates supplied review metadata on legacy process versions", () => {
    const fixture = scoreFixture();
    fixture.process_version = 3;
    fixture.review!.status = "complete";
    fixture.review!.reviewed_at = "2026-09-08";
    fixture.review!.reviewed_ref = "openclaw@example";

    const result = qaMaturityScoresSchema.safeParse(fixture);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        message: "complete reviews cannot contain blocked or not-reviewed categories",
      }),
    );
  });

  it("rejects review dates that cannot be ordered as ISO dates", () => {
    const fixture = scoreFixture();
    fixture.review!.reviewed_at = "2026-9-30";

    const result = qaMaturityScoresSchema.safeParse(fixture);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: ["review", "reviewed_at"] }),
    );
  });
});
