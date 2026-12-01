# MCP 接口

Sakura Player 内置 [Model Context Protocol](https://modelcontextprotocol.io/) 服务，允许支持 MCP 的 AI 应用查询当前播放状态、本地曲库并控制播放器。

模型配置与歌词翻译的使用步骤见 [AI 功能](/ai)。MCP 的连接密钥与模型 API Key 分别管理，使用 MCP 无需在播放器内配置 AI 模型。

## 连接

MCP 服务默认关闭。先在 **设置 → AI 集成 → MCP** 中启用，再使用设置页显示的实际端口与连接密钥。

- **传输协议**：Streamable HTTP
- **地址**：`http://127.0.0.1:<port>/mcp`
- **默认端口**：`14569`（可配置，已保存的端口保留；与原版并存时请使用不同端口和密钥）
- **会话模式**：有状态 JSON 响应；空闲会话会自动释放

支持直接填写远程 MCP URL 的客户端可使用：

```json
{
  "mcpServers": {
    "sakura-player": {
      "type": "http",
      "url": "http://127.0.0.1:14569/mcp",
      "headers": {
        "X-MCP-Key": "设置页配置详情中显示的连接密钥"
      }
    }
  }
}
```

不同 AI 客户端的配置字段可能不同，请以客户端当前文档为准。连接前应保持 Sakura Player 正在运行。

## 工具

| 工具                          | 参数                                   | 说明                                                              |
| ----------------------------- | -------------------------------------- | ----------------------------------------------------------------- |
| `get_playback_status`         | —                                      | 获取播放状态、队列索引、进度、音量和播放模式                      |
| `get_now_playing`             | —                                      | 获取不含完整歌词正文的当前曲目轻量快照                            |
| `get_current_lyric_context`   | `radius?`                              | 读取当前播放位置的歌词行及前后文（`radius` 为 `0`–`3`，默认 `1`） |
| `get_current_song_highlights` | —                                      | 按平台获取副歌 `chorus` 与高潮 `climax` 标注、毫秒区间与匹配依据  |
| `get_queue`                   | `offset?`, `limit?`                    | 读取当前播放队列，默认 50 条，最多 100 条                         |
| `play`                        | —                                      | 继续播放                                                          |
| `pause`                       | —                                      | 暂停播放                                                          |
| `stop`                        | —                                      | 停止播放                                                          |
| `next_track`                  | —                                      | 下一曲                                                            |
| `previous_track`              | —                                      | 上一曲                                                            |
| `toggle_like`                 | —                                      | 切换当前曲目喜欢状态                                              |
| `seek`                        | `positionMs`                           | 跳转到指定毫秒位置                                                |
| `set_volume`                  | `volume`                               | 设置音量，范围 `0` 到 `1`                                         |
| `set_play_mode`               | `repeat?`, `shuffle?`                  | 设置循环和随机播放模式                                            |
| `play_track`                  | `track`                                | 传入完整 Track 请求播放，可直接使用搜索结果                       |
| `add_to_queue`                | `tracks`, `position?`                  | 添加 1–50 个完整 Track；`position` 为 `next`/`end`                |
| `search_library`              | `query`, `limit?`                      | 搜索本地曲库，默认返回 20 条，最多 100 条                         |
| `search_online_songs`         | `platform`, `query`, `page?`, `limit?` | 搜索在线音乐资源，单页最多返回 50 条                              |
| `get_random_tracks`           | `limit?`                               | 随机获取曲目，默认 10 条，最多 50 条                              |
| `list_albums`                 | `limit?`                               | 获取专辑摘要，默认 50 条，最多 100 条                             |
| `list_artists`                | `limit?`                               | 获取艺术家摘要，默认 50 条，最多 100 条                           |

## 播放状态

`get_playback_status` 返回播放状态、进度、时长、音量、播放模式和 `currentIndex`。索引从 0 开始，无当前队列项时为 -1；可据此调用 `get_queue` 读取附近的曲目。

## 播放队列

调用 `get_queue`，可传入 `offset`（默认 `0`）和 `limit`（默认 `50`，范围 1–100）。返回 `tracks`、`total`、`currentIndex` 和 `offset`；`currentIndex` 是当前曲目在整个队列中的索引，从 0 开始，无当前队列项时为 `-1`。顺序与播放器队列一致，偏移超出队列时 `tracks` 为空。

```json
{ "offset": 0, "limit": 20 }
```

主窗口不可用或未响应时，工具返回错误。

## 资源

| URI                               | 说明                           |
| --------------------------------- | ------------------------------ |
| `sakura-player://now-playing`     | 不含完整歌词的当前播放轻量快照 |
| `sakura-player://library/summary` | 曲库歌曲、专辑与艺术家数量     |
| `splayer://now-playing`           | 当前播放的旧 URI 兼容别名      |
| `splayer://library/summary`       | 曲库摘要的旧 URI 兼容别名      |

旧 URI 继续返回相同的当前数据，无需为资源地址迁移客户端。它们属于 MCP 资源标识，不是系统注册的 URL 协议，也不会改变 `orpheus://`。客户端配置中的 `sakura-player` 是独立的服务名称；手动配置项的名称可自定，自动配置不会覆盖上游的 `splayer-next` 项。

## 使用 MCP Inspector 调试

```bash
npx @modelcontextprotocol/inspector
```

在 Inspector 中选择 Streamable HTTP，并填写 `http://127.0.0.1:14569/mcp`。如果连接失败，请检查 MCP 服务开关和设置页显示的实际端口。
