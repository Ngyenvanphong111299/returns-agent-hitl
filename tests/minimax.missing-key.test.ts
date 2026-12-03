import { describe, expect, it } from "vitest";
import { runMinimaxAgent } from "../src/lib/agent/minimax";

describe("MiniMax missing key", () => {
  it("throws a clear error when MINIMAX_API_KEY is absent", async () => {
    const prev = process.env.MINIMAX_API_KEY;
    delete process.env.MINIMAX_API_KEY;
    await expect(
      runMinimaxAgent({
        caseId: "x",
        caseNumber: "X",
        orderNumberInput: "VD-10041",
        customerEmailInput: "aria.chen@example.com",
        requestType: "return",
        reasonCode: "changed_mind",
        customerMessage: "test",
      }),
    ).rejects.toThrow(/MINIMAX_API_KEY is missing/);
    if (prev === undefined) delete process.env.MINIMAX_API_KEY;
    else process.env.MINIMAX_API_KEY = prev;
  });
});
