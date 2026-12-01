import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  isPackaged: true,
  exePath: "",
  defaultUserData: "",
  currentUserData: "",
  currentSessionData: "",
}));

vi.mock("electron", () => ({
  app: {
    get isPackaged() {
      return state.isPackaged;
    },
    getPath: (name: string) => {
      if (name === "exe") return state.exePath;
      if (name === "userData") return state.currentUserData;
      return state.defaultUserData;
    },
    setPath: (name: string, value: string) => {
      if (name === "userData") state.currentUserData = value;
      if (name === "sessionData") state.currentSessionData = value;
    },
  },
}));

describe("便携模式路径解析与目录隔离", () => {
  let tempRoot: string;
  const originalPlatform = process.platform;

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("PORTABLE_EXECUTABLE_DIR", undefined);
    delete process.env.SPLAYER_PORTABLE;
    tempRoot = mkdtempSync(path.join(tmpdir(), "sakura-portable-"));
    state.isPackaged = true;
    state.exePath = path.join(tempRoot, "Sakura-Player.exe");
    state.defaultUserData = path.join(tempRoot, "AppData", "Sakura Player");
    state.currentUserData = state.defaultUserData;
    state.currentSessionData = "";
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
    delete process.env.SPLAYER_PORTABLE;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("无哨兵时不启用便携模式也不在 exe 同级创建数据目录", async () => {
    mkdirSync(path.join(tempRoot, "UserData"));
    const mod = await import("./paths");
    expect(mod.isPortableMode).toBe(false);
    expect(process.env.SPLAYER_PORTABLE).toBeUndefined();
    expect(state.currentUserData).toBe(state.defaultUserData);
    expect(state.currentSessionData).toBe("");
    expect(existsSync(path.join(tempRoot, "SakuraPlayerData"))).toBe(false);
  });

  it("存在 .portable 哨兵时启用便携模式并写入独立 SakuraPlayerData 目录", async () => {
    writeFileSync(path.join(tempRoot, ".portable"), "");
    mkdirSync(path.join(tempRoot, "UserData"));
    const mod = await import("./paths");
    const expected = path.join(tempRoot, "SakuraPlayerData");
    expect(mod.isPortableMode).toBe(true);
    expect(process.env.SPLAYER_PORTABLE).toBe("1");
    expect(state.currentUserData).toBe(expected);
    expect(state.currentSessionData).toBe(expected);
    expect(mod.dataRoot).toBe(path.join(expected, "app-data"));
    expect(existsSync(expected)).toBe(true);
  });

  it("存在 SakuraPlayerData 目录时自动启用便携模式", async () => {
    const expected = path.join(tempRoot, "SakuraPlayerData");
    mkdirSync(expected);
    const mod = await import("./paths");
    expect(mod.isPortableMode).toBe(true);
    expect(process.env.SPLAYER_PORTABLE).toBe("1");
    expect(state.currentUserData).toBe(expected);
    expect(state.currentSessionData).toBe(expected);
  });

  it("未打包环境无 PORTABLE_EXECUTABLE_DIR 时即使有哨兵也不启用便携模式", async () => {
    state.isPackaged = false;
    writeFileSync(path.join(tempRoot, ".portable"), "");
    const mod = await import("./paths");
    expect(mod.isPortableMode).toBe(false);
    expect(state.currentUserData).toBe(state.defaultUserData);
  });

  it("显式设置 PORTABLE_EXECUTABLE_DIR 时写入独立目录并与上游目录隔离", async () => {
    state.isPackaged = false;
    const portableDir = path.join(tempRoot, "legacy-portable");
    mkdirSync(path.join(portableDir, "UserData"), { recursive: true });
    vi.stubEnv("PORTABLE_EXECUTABLE_DIR", portableDir);
    const mod = await import("./paths");
    const expected = path.join(portableDir, "SakuraPlayerData");
    expect(mod.isPortableMode).toBe(true);
    expect(process.env.SPLAYER_PORTABLE).toBe("1");
    expect(state.currentUserData).toBe(expected);
    expect(state.currentSessionData).toBe(expected);
    expect(mod.configDir).toBe(path.join(expected, "app-data", "config"));
    expect(existsSync(expected)).toBe(true);
  });
});
