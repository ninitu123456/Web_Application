import { describe, expect, it } from "vitest";
import { questionErrors, stepsFor } from "./ItemFormPage";

describe("post wizard steps", () => {
  it("gives FOUND posts four steps and LOST posts three", () => {
    expect(stepsFor("FOUND")).toEqual(["type", "info", "questions", "review"]);
    expect(stepsFor("LOST")).toEqual(["type", "info", "review"]);
  });
});
describe("verification question validation", () => {
  it("requires at least one non-empty question", () => {
    expect(questionErrors([""])[0]).toMatch(/ít nhất 1 câu hỏi/);
    expect(questionErrors(["  ", ""])[0]).toMatch(/ít nhất 1 câu hỏi/);
    expect(questionErrors(["Bên trong có gì?"])).toEqual({});
  });
  it("flags case-insensitive duplicates on the later row and ignores blank rows", () => {
    expect(questionErrors(["Màu gì?", "", "màu gì?"])).toEqual({
      2: "Câu hỏi này bị trùng với câu ở trên.",
    });
  });
});
