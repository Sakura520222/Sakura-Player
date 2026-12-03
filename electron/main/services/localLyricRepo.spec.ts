import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Track } from "@shared/types/player";

const state = vi.hoisted(() => ({
  dirs: [] as string[],
  enabled: true,
  getMatchedId: vi.fn(),
}));
vi.mock("node:fs/promises", async (load) => {
  const fs = await load<typeof import("node:fs/promises")>();
  return { ...fs, readdir: vi.fn(fs.readdir) };
});
vi.mock("@main/store", () => ({
  store: { get: (key: string) => (key === "localLyric.repoDirs" ? state.dirs : state.enabled) },
}));
vi.mock("@main/database/lyricMatchCache", () => ({
  buildFingerprint: () => "track",
  getMatchedId: state.getMatchedId,
}));

import {
  getLocalTTMLSavePath,
  matchLocalLyric,
  pruneLocalLyricRepos,
  saveLocalTTML,
} from "./localLyricRepo";

const song: Track = {
  id: "123",
  source: "netease",
  title: "夜曲",
  artists: [{ name: "周杰伦" }],
  duration: 0,
};
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "splayer-lyrics-"));
  state.dirs = [root];
  state.enabled = true;
  state.getMatchedId.mockReset();
});
afterEach(async () => {
  state.dirs = [];
  pruneLocalLyricRepos();
  await rm(root, { recursive: true, force: true });
});

it("同 ID 按格式偏好和目录顺序选择，空文件继续回退", async () => {
  const first = join(root, "A");
  const second = join(root, "B");
  for (const dir of [first, second]) await mkdir(dir);
  await writeFile(join(first, "123.lrc"), "第一目录");
  await writeFile(join(second, "收藏.123.lrc"), "第二目录");
  await writeFile(join(second, "123.ttml"), '<tt><amll:meta key="ncmMusicId" value="123"/></tt>');
  await writeFile(join(first, "123.ass"), " ");
  state.dirs = [first, second];
  expect(await matchLocalLyric(song)).toMatchObject({ content: expect.stringContaining("<tt>") });
  vi.mocked(readdir).mockClear();
  expect(await matchLocalLyric(song, ["ass", "lrc", "ttml"])).toMatchObject({
    content: "第一目录",
  });
  state.dirs.reverse();
  expect(await matchLocalLyric(song, ["lrc"])).toMatchObject({ content: "第二目录" });
  expect(readdir).not.toHaveBeenCalled();
});

it("TTML 解码标题并保留多个平台 ID，文件名不能把它分配给其他平台", async () => {
  const text =
    "<tt><head><amll:meta key='musicName' value='A &amp; B&#x21;'/>" +
    "<amll:meta key='ncmMusicId' value='77'/><amll:meta key='ncmMusicId' value='78'/></head></tt>";
  await writeFile(join(root, "77.ttml"), text);
  expect(await matchLocalLyric({ ...song, title: "A & B!" })).toMatchObject({ content: text });
  for (const id of ["77", "78"]) {
    expect(await matchLocalLyric({ ...song, id })).toMatchObject({ content: text });
  }
  expect(await matchLocalLyric({ ...song, source: "qqmusic", extId: "77" })).toBeNull();
  expect(await matchLocalLyric({ ...song, source: "kugou", extId: "77" })).toBeNull();
});

it("QQ 的数字 songId 可匹配文件名，songmid 可匹配 TTML 或缓存记录", async () => {
  const qq = { ...song, source: "qqmusic", id: "abcMID" } as const;
  await writeFile(join(root, "abcMID.lys"), "仅文件名");
  await writeFile(join(root, "收藏.987.srt"), "数字 ID");
  expect(await matchLocalLyric(qq)).toBeNull();
  expect(await matchLocalLyric({ ...qq, extId: "987" })).toMatchObject({ content: "数字 ID" });
  state.getMatchedId.mockImplementation((_key, platform) =>
    platform === "qqmusic" ? { platformId: "987", extra: { mid: qq.id } } : null,
  );
  expect(await matchLocalLyric({ ...song, source: "local" })).toMatchObject({ content: "数字 ID" });
  const meta = '<tt><amll:meta key="qqMusicId" value="abcMID"/></tt>';
  await writeFile(join(root, "收藏.ttml"), meta);
  await vi.waitFor(async () => expect(await matchLocalLyric(qq)).toMatchObject({ content: meta }));
});

it("按歌手区分同名歌词，子目录中的新增、原地修改与删除会更新索引", async () => {
  const sub = join(root, "收藏");
  await mkdir(sub);
  expect(await matchLocalLyric(song)).toBeNull();
  const file = join(sub, "自校.lrc");
  await writeFile(file, "[ti:夜曲]\n[ar:周杰伦]");
  await writeFile(join(sub, "翻唱.lys"), "[ti:夜曲]\n[ar:其他歌手]");
  await vi.waitFor(async () =>
    expect(await matchLocalLyric(song)).toMatchObject({
      content: expect.stringContaining("周杰伦"),
    }),
  );
  await writeFile(file, "[ti:新歌]\n[ar:周杰伦]");
  await vi.waitFor(async () => {
    expect(await matchLocalLyric({ ...song, title: "新歌" })).toMatchObject({
      content: expect.stringContaining("新歌"),
    });
    expect(await matchLocalLyric(song)).toMatchObject({
      content: expect.stringContaining("其他歌手"),
    });
  });
  await rm(file);
  await vi.waitFor(async () =>
    expect(await matchLocalLyric({ ...song, title: "新歌" })).toBeNull(),
  );
});

it("关闭时跳过扫描，并发匹配复用扫描，切换目录后旧请求不覆盖新结果", async () => {
  state.enabled = false;
  expect(await matchLocalLyric(song)).toBeNull();
  expect(readdir).not.toHaveBeenCalled();
  state.enabled = true;
  await writeFile(join(root, "123.lrc"), "旧目录");
  const other = join(root, "新目录");
  await mkdir(other);
  const pending = [matchLocalLyric(song), matchLocalLyric(song)];
  state.dirs = [other];
  pruneLocalLyricRepos();
  expect(await matchLocalLyric(song)).toBeNull();
  expect(await Promise.all(pending)).toMatchObject([{ content: "旧目录" }, { content: "旧目录" }]);
  expect(await matchLocalLyric(song)).toBeNull();
  expect(vi.mocked(readdir).mock.calls.filter(([dir]) => dir === root)).toHaveLength(1);
});

it("保存路径复用任一目录中已命中的文件，并重新读取更新后的内容", async () => {
  const first = join(root, "A");
  const second = join(root, "B");
  for (const dir of [first, second]) await mkdir(dir);
  const existing =
    '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:amll="http://www.example.com/ns/amll">' +
    '<head><metadata><amll:meta key="ncmMusicId" value="77"/>' +
    '<amll:meta key="ncmMusicId" value="78"/></metadata></head>' +
    '<body><div><p begin="0s" end="1s">词</p></div></body></tt>';
  await writeFile(join(first, "77.ttml"), existing);
  state.dirs = [second, first];
  // 先触发一次匹配建立索引，保存路径按第二个平台 ID 复用已有文件
  await matchLocalLyric({ ...song, id: "77" });
  const track = { ...song, id: "78" };
  expect(await getLocalTTMLSavePath(track)).toBe(join(first, "77.ttml"));
  const updated = existing.replace("词", "更新");
  expect(await saveLocalTTML(track, updated)).toBe(join(first, "77.ttml"));
  expect(await readFile(join(first, "77.ttml"), "utf8")).toBe(updated);
  expect(await matchLocalLyric(track)).toMatchObject({ content: updated });
});

it("库中无命中时保存到首个目录并生成稳定文件名，新文件可被匹配", async () => {
  await matchLocalLyric(song);
  const path = await getLocalTTMLSavePath(song);
  expect(path).toContain(root);
  expect(path).toMatch(/\.ttml$/);
  expect(await getLocalTTMLSavePath(song)).toBe(path);
  const text =
    '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:amll="http://www.example.com/ns/amll">' +
    '<head><metadata><amll:meta key="musicName" value="夜曲"/></metadata></head>' +
    '<body><div><p begin="0s" end="1s">词</p></div></body></tt>';
  expect(await saveLocalTTML(song, text)).toBe(path);
  expect(await readFile(path, "utf8")).toBe(text);
  await vi.waitFor(async () =>
    expect(await matchLocalLyric(song)).toMatchObject({ content: text }),
  );
});

it("未启用或未配置目录时保存路径报错", async () => {
  state.enabled = false;
  await expect(getLocalTTMLSavePath(song)).rejects.toThrow("本地歌词库未启用或未配置目录");
  state.enabled = true;
  state.dirs = [];
  await expect(getLocalTTMLSavePath(song)).rejects.toThrow("本地歌词库未启用或未配置目录");
});
