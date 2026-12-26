import { describe, expect, it } from "vitest";
import { addAbsence } from "./useAway";

describe("addAbsence", () => {
  it("adds one absence and its length", () => {
    expect(addAbsence({ times: 1, seconds: 10 }, 1000, 41_400)).toEqual({ times: 2, seconds: 50 });
  });
  it("leaves out a reload or a glance", () => {
    expect(addAbsence({ times: 1, seconds: 10 }, 1000, 3500)).toEqual({ times: 1, seconds: 10 });
  });
});
