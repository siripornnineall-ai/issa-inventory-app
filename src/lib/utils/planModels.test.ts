import { describe, expect, it } from "vitest";
import { isPlanModel } from "./productionPlan";

describe("รุ่นที่โชว์ในหน้าวางแผนผลิต", () => {
  it("เอาเฉพาะ Billie Slim / Billie Wide / Wendy Mid", () => {
    expect(isPlanModel("Billie Slim")).toBe(true);
    expect(isPlanModel("billie  wide")).toBe(true);
    expect(isPlanModel("Wendy Mid")).toBe(true);
    expect(isPlanModel("Jackson Wide")).toBe(false);
    expect(isPlanModel("Wendy Mid Plus")).toBe(false);
  });
});
