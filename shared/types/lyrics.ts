import type { Platform } from "./platform";
import type { Track } from "./player";
import type {
  LyricFormat,
  LyricInput as BaseLyricInput,
  LyricLine as BaseLyricLine,
  LyricMetadata,
  LyricResult,
  LyricSpan,
  LyricWord,
} from "lyric-kit";

export type { LyricFormat, LyricMetadata, LyricResult, LyricSpan, LyricWord };

/** 辅助片段保留原词范围，端点均为主歌词 words 的包含下标 */
export interface AuxiliaryLyricSpan extends LyricSpan {
  from?: number;
  to?: number;
}

export type RomanizationSpan = AuxiliaryLyricSpan;

/** 保留与主歌词同一毫秒时间轴的辅助逐字轨道 */
export interface LyricLine extends BaseLyricLine {
  /** 显示用均分时间仍允许被声学对齐替换 */
  estimatedTiming?: boolean;
  translationWords?: AuxiliaryLyricSpan[];
  romanizationWords?: RomanizationSpan[];
  translationLanguage?: string;
  romanizationLanguage?: string;
}

/** 独立辅助轨道，按主歌词行的解析顺序记录，空文本表示清除 */
export interface LyricAuxiliaryLine {
  text: string;
  language?: string;
  words?: AuxiliaryLyricSpan[];
  wordCount: number;
}

export interface LyricAuxiliaryData {
  translation?: LyricAuxiliaryLine[];
  romanization?: LyricAuxiliaryLine[];
}

export interface LyricInput extends BaseLyricInput {
  /** 播放器内部轨道及原词关联，不写入通用歌词正文 */
  auxiliary?: LyricAuxiliaryData;
}

/** 默认格式优先级 */
export const DEFAULT_LYRIC_FORMAT_ORDER: readonly LyricFormat[] = [
  "ttml",
  "lys",
  "qrc",
  "krc",
  "yrc",
  "lrc",
  "ass",
  "srt",
];

/** 歌词来源 */
export type LyricSource = "external" | "embedded" | "online";

/** 歌词数据 */
export type LyricData = {
  source: LyricSource;
  format: LyricFormat;
  /** 本次解析结果是否具有真实或统一生成的逐字时间 */
  wordTimed?: boolean;
  /** 在线歌词所属平台，仅 source=online 时有值 */
  platform?: Platform;
  /** 与基准比较得出的时间校正量，解析后加到歌词时间上 */
  timeShiftMs?: number;
} | null;

/** 原始歌词的格式及独立辅助轨道，主歌词原文单独写入标准歌词标签 */
export type LyricStorageData = Omit<LyricInput, "content" | "format"> & { format: LyricFormat };

/** 平台额外字段 */
export interface LyricMatchExtra {
  /** QM 的 mid */
  mid?: string;
}

/** 歌词匹配结果 */
export interface LyricMatchResult extends LyricInput {
  platform: Platform;
  /** 主歌词格式 */
  format: LyricFormat;
  /** 平台额外字段，netease/kugou 暂未使用 */
  extra?: LyricMatchExtra;
}

/** 歌词匹配 IPC 响应 */
export type LyricMatchResponse =
  { ok: true; data: LyricMatchResult | null } | { ok: false; error: string };

/** 手动匹配的歌词来源，ttml 指 AMLL TTML DB */
export type LyricMatchSource = Platform | "ttml";

/** 用户手动选择的歌词 */
export interface LyricManualMatch {
  platform: LyricMatchSource;
  /** 歌曲 id，KG 为 hash，TTML 为 AMLL 条目 id */
  id: string;
  name: string;
  artist: string;
  /** 毫秒 */
  duration?: number;
}

/** 候选与歌曲吻合的方面 */
export type LyricCandidateTag = "name" | "artist" | "duration";

/** 歌词搜索候选 */
export interface LyricSearchCandidate extends LyricManualMatch {
  album?: string;
  tags: LyricCandidateTag[];
  /** 是否为自动匹配规则下的最佳候选 */
  best: boolean;
  /** 是否为自动流程在该来源实际使用的歌曲 */
  autoMatched: boolean;
}

/** 歌词候选搜索 IPC 响应 */
export type LyricSearchResponse =
  { ok: true; data: LyricSearchCandidate[] } | { ok: false; error: string };

/** 歌词原文读取结果 */
export type LyricTextResponse = { ok: true; data: string | null } | { ok: false; error: string };

/** 本地歌词库命中响应：内容必带，TTML 附原词附件，LRC 附翻译/音译 sidecar */
export type LocalLyricResponse =
  { ok: true; data: LyricInput | null } | { ok: false; error: string };

export const LYRIC_COMPATIBLE_FORMATS = ["lrc", "enhanced-lrc", "yrc", "qrc", "lys"] as const;
export type CompatibleLyricFormat = (typeof LYRIC_COMPATIBLE_FORMATS)[number];

/** 歌词文件保存请求及与对应主文件共用文件名的独立轨道 */
export interface LyricSaveFilesRequest {
  track: Track;
  lrc?: string;
  compatibleFormat?: CompatibleLyricFormat;
  translation?: string;
  romanization?: string;
  ttml?: string;
  auxiliary?: LyricAuxiliaryData;
  saveTtmlAs?: boolean;
}

/** 单个歌词文件的保存结果 */
export type LyricFileSaveOutcome =
  { status: "saved"; path: string } | { status: "canceled" } | { status: "failed"; error: string };

export interface LyricSaveFilesResult {
  lrc?: LyricFileSaveOutcome;
  ttml?: LyricFileSaveOutcome;
  translation?: LyricFileSaveOutcome;
  romanization?: LyricFileSaveOutcome;
}

/** 文件预览只读取现有内容；另存为的目标在保存时选择 */
export type LyricFilePreviewOutcome =
  | { status: "ready"; content: string; exists: boolean; path?: string; needsDestination?: boolean }
  | { status: "failed"; error: string };

export interface LyricPreviewFilesResult {
  lrc?: LyricFilePreviewOutcome;
  ttml?: LyricFilePreviewOutcome;
  translation?: LyricFilePreviewOutcome;
  romanization?: LyricFilePreviewOutcome;
}

/** 渲染端歌词匹配入口 */
export interface LyricsApi {
  /** 按 id 直取某平台歌词，KG 依赖 track 的歌名和时长，prefetch 为 false 时不预热 TTML */
  matchById: (
    platform: Platform,
    id: string,
    track?: Track,
    prefetch?: boolean,
  ) => Promise<LyricMatchResponse>;
  /** 按 Track 元数据在某平台模糊搜索歌词 */
  matchByQuery: (platform: Platform, track: Track) => Promise<LyricMatchResponse>;
  /** 清除验证不通过的模糊匹配映射 */
  forgetMatch: (track: Track, platform: Platform) => Promise<void>;
  /** 记住验证通过的替代候选，下次直接使用 */
  rememberMatch: (track: Track, platform: Platform, id: string) => Promise<void>;
  /** 按关键词搜索某来源的歌词候选，并与歌曲比对 */
  searchCandidates: (
    platform: LyricMatchSource,
    keyword: string,
    track: Track,
  ) => Promise<LyricSearchResponse>;
  /** 按 AMLL 条目 id 取 TTML 歌词 */
  fetchTTMLById: (id: string) => Promise<LyricTextResponse>;
  /** 读取歌曲的手动选择 */
  getManualMatch: (track: Track) => Promise<LyricManualMatch | null>;
  /** 保存歌曲的手动选择 */
  setManualMatch: (track: Track, match: LyricManualMatch) => Promise<void>;
  /** 清除歌曲的手动选择 */
  clearManualMatch: (track: Track) => Promise<void>;
  /** 抓取 AMLL TTML DB 的 TTML 歌词，仅 NCM/QM 适用 */
  fetchTTMLOverlay: (track: Track, platform: "netease" | "qqmusic") => Promise<LyricTextResponse>;
  /** 按 Track 元数据搜索 AMLL TTML DB，用于没有可用平台 ID 或 ID 未命中的歌曲 */
  searchTTML: (track: Track) => Promise<LyricTextResponse>;
  /**
   * 在本地歌词库中按歌曲信息和格式偏好匹配，命中含 TTML 原词附件与 LRC sidecar
   * @param track - 当前歌曲
   * @param order - 用户设置的格式顺序
   * @returns 歌词及附件读取结果
   */
  matchLocalLyric: (track: Track, order: readonly LyricFormat[]) => Promise<LocalLyricResponse>;
  /** 弹出目录选择器，返回所选本地歌词库目录 */
  pickLyricRepoDir: () => Promise<string | null>;
  /** 保存同名 LRC 或另存为，并按配置保存 TTML 到本地库 */
  saveFiles: (request: LyricSaveFilesRequest) => Promise<LyricSaveFilesResult>;
  /** 读取与实际保存相同目标的原有歌词，不选择路径或写入文件 */
  previewFiles: (request: LyricSaveFilesRequest) => Promise<LyricPreviewFilesResult>;
}
