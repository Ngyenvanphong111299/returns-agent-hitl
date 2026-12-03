import { beforeEach, afterEach, describe, expect, it } from "vitest";
import { getAgentMode } from "../src/lib/agent/run";

const KEYS = ["AGENT_MODE", "MINIMAX_API_KEY"] as const;
let snapshot: Record<string, string | undefined> = {};

beforeEach(() => {
  snapshot = {};
  for (const k of KEYS) snapshot[k] = process.env[k];
});

afterEach(() => {
  for (const k of KEYS) {
    if (snapshot[k] === undefined) delete process.env[k];
    else process.env[k] = snapshot[k];
  }
});

describe("getAgentMode", () => {
  it("defaults to offline when no key and no AGENT_MODE", () => {
    delete process.env.AGENT_MODE;
    delete process.env.MINIMAX_API_KEY;
    expect(getAgentMode()).toBe("offline");
  });

  it("defaults to minimax when MINIMAX_API_KEY is set", () => {
    delete process.env.AGENT_MODE;
    process.env.MINIMAX_API_KEY = "test-key";
    expect(getAgentMode()).toBe("minimax");
  });

  it("honors explicit AGENT_MODE=offline even with a key", () => {
    process.env.AGENT_MODE = "offline";
    process.env.MINIMAX_API_KEY = "test-key";
    expect(getAgentMode()).toBe("offline");
  });

  it("honors AGENT_MODE=gemini", () => {
    process.env.AGENT_MODE = "gemini";
    expect(getAgentMode()).toBe("gemini");
  });
});
