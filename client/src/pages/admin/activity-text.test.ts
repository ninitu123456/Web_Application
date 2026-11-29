import { describe, expect, it } from "vitest";
import { activityLink, activityTone, activityVerb } from "./activity-text";

describe("activity sentences", () => {
  it("phrases actions as verbs between the actor and the target", () => {
    expect(
      activityVerb({ action: "CLAIM_REJECTED", entityType: "CLAIM" }),
    ).toBe("từ chối yêu cầu nhận");
    expect(
      activityVerb({ action: "HANDOVER_DISPUTED", entityType: "CLAIM" }),
    ).toBe("báo sự cố bàn giao");
    expect(
      activityVerb({
        action: "USER_STATUS_CHANGED",
        entityType: "USER",
        details: { status: "SUSPENDED" },
      }),
    ).toBe("đình chỉ tài khoản");
  });

  it("colours incidents, refusals and approvals", () => {
    expect(
      activityTone({ action: "HANDOVER_DISPUTED", entityType: "CLAIM" }),
    ).toBe("amber");
    expect(
      activityTone({ action: "CLAIM_REJECTED", entityType: "CLAIM" }),
    ).toBe("red");
    expect(
      activityTone({ action: "CLAIM_APPROVED", entityType: "CLAIM" }),
    ).toBe("green");
    expect(
      activityTone({
        action: "USER_STATUS_CHANGED",
        entityType: "USER",
        details: { status: "ACTIVE" },
      }),
    ).toBe("green");
    expect(
      activityTone({ action: "CATEGORY_CREATED", entityType: "CATEGORY" }),
    ).toBe("blue");
  });

  it("links a claim to its item and skips missing records", () => {
    expect(
      activityLink({
        entityType: "CLAIM",
        entityId: 7,
        target: { itemId: 12 },
      }),
    ).toBe("/quan-tri/bai-dang/12");
    expect(
      activityLink({ entityType: "CLAIM", entityId: 7, target: null }),
    ).toBeNull();
    expect(activityLink({ entityType: "USER", entityId: 3 })).toBe(
      "/quan-tri/nguoi-dung/3",
    );
  });
});
