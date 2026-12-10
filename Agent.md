# LingoFlow Agent 说明

这是给 coding agent 使用的项目速记。开始改代码前先读这里，这样用户就不用每次重新介绍项目背景。`CLAUDE.md` 通过 `@Agent.md` 引用本文件，Claude Code 会自动加载它。

## 项目简介

LingoFlow 是一个个人使用的英语学习软件，核心目标是帮助用户围绕真实视频内容做 shadowing、精听、精读、填词和词汇积累。产品优先服务个人学习效率，而不是多人协作、课程销售或通用视频平台。

用户可以导入 YouTube、Bilibili 或本地视频，获取或上传字幕，然后通过 CC 字幕、Echo Scribe、填词和字幕剧场等模式学习。字幕剧场里可以选词查询，查过的词都进“随手词典”。

当前实现偏共享视频库设计：导入的视频保存在本地数据库，并显示在 dashboard 中供所有用户复用。但产品定位仍然是个人英语学习工具，设计和功能取舍应优先考虑单个学习者的沉浸感、复习效率和长期积累。

**只在本机运行，不部署。** YouTube 会拦截云服务器（例如 Vercel）的字幕请求，而且 AI 查询走本机的 Claude CLI，所以应用只跑在用户自己的电脑上，家里其它设备通过局域网访问。可以放心依赖本机文件、本机 CLI 和本地数据库。

## 技术栈

- Next.js 16 App Router、React 19、TypeScript
- Tailwind CSS 4
- next-intl 负责国际化
- 数据库：本地 SQLite 文件，经 libSQL（`@libsql/client`，Turso 的 SQLite）访问；默认 `.local/lingoflow.db`（不进 git）
- `components/ui` 中的 shadcn 风格 UI primitives
- Tiptap 用于 Echo Scribe 编辑器
- AI：`lib/ai/models.ts` 是模型目录（客户端可安全引用）。默认用本机 Claude CLI（`claude -p`，走用户自己的 Claude 订阅登录，见 `lib/ai/claude-cli.ts`）；也可选 Gemini / OpenAI / DeepSeek（需要对应 API Key）。客户端组件不要 import `lib/ai/client.ts` 或 `lib/ai/services.ts`（它们会带入 server-only 代码），纯解析逻辑放在 `lib/ai/enhance-format.ts`。
- **应用内的 AI 调用目前只开了字幕剧场的选词查询**（`/api/ai/lookup`，提示词和输出格式在 `lib/ai/lookup.ts`）。开关集中在 `lib/ai/features.ts`：字幕润色的“调用 API”（`/api/ai/enhance`）和词汇解释（`/api/ai/explain`）都是关的，路由返回 403，入口也隐藏。只“复制提示词给用户自己去聊天应用里用”的流程不受影响。

## 常用命令

- `npm run dev` / `npm start` 只监听本机（127.0.0.1）。
- `npm run dev:lan` / `npm run start:lan` 监听局域网 IPv4（0.0.0.0），供家里其它设备访问。
- `npm run build` 检查生产构建。
- `npm run db:backup` 立即备份一次数据库（平时服务运行时每天自动备份，见下方“备份”）。
- `npm run db:import` 一次性把旧 Supabase 数据导入本地数据库（只读 Supabase；目标库已有用户时拒绝执行）。
- `npm run lint` 运行 ESLint。
- `npm run format:check` 检查 Prettier 格式。
- `npm run format` 应用 Prettier 格式化。

本地环境变量写在 `.env.local`，参考 `.env.example`。

- `LINGOFLOW_DB_URL` 可选；默认 `file:.local/lingoflow.db`。也可指向另一个文件或 Turso 数据库（`libsql://…`，配合 `TURSO_AUTH_TOKEN`）。
- `LINGOFLOW_BACKUP_DIR` 可选；备份目录，默认 iCloud Drive 的 `LingoFlow Backups`，设为 `off` 关闭。
- `NEXT_PUBLIC_SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY` 只给 `npm run db:import` 用，应用本身不再连接 Supabase。
- `BILIBILI_COOKIE` 可选；只有当 Bilibili 字幕访问需要登录 cookie 时才需要。
- `GEMINI_API_KEY`、`OPENAI_API_KEY`、`DEEPSEEK_API_KEY` 可选；只在选用对应模型时需要。
- `CLAUDE_CLI_PATH` 可选；Claude CLI 不在 PATH 或 `~/.local/bin` 时指定其路径。使用 Claude 订阅模型前需先安装 CLI 并运行一次 `claude` 登录。

只在说明文档中写环境变量名、用途和是否必需，不要写真实 secret、cookie 或 token。需要新增环境变量时，同步更新 `.env.example` 和本文件。

## 用户与访问（重要）

- 没有密码。开始页（`app/[locale]/page.tsx` → `components/auth/start-page.tsx`）列出用户，选中后把用户 id 写进 httpOnly cookie `lingo-user`，随时可用 header 的“切换用户”换人。家里人各自一个用户。
- 当前用户只从 `lib/auth/current-user.ts` 的 `getCurrentUser()` / `getCurrentUserId()` 取。以后要加真正的登录，只改这里。
- `proxy.ts`（Next 16 里 middleware 改名为 proxy）：拒绝非本机/局域网地址（`lib/net/local-network.ts`），未选用户时把受保护页面重定向到开始页。这个地址检查只是第二道防线（`X-Forwarded-For` 可被伪造），真正的保护是监听地址：`start` 只听 127.0.0.1，`start:lan` 只听 IPv4，躲在路由器 NAT 后面。
- **在咖啡馆、酒店、机场等公共 Wi-Fi 上只用 `npm start`（或 `npm run dev`），不要用 `start:lan` / `dev:lan`**：同一网络里的陌生人也算“局域网”，没有密码就能看到并修改所有数据。
- 视频库（`videos`、`transcripts`）所有用户共享；`user_*` 表按 `user_id` 归属。

## 备份

- `instrumentation.ts` 在服务启动时调用 `lib/db/backup.ts` 的 `scheduleBackups()`：启动 2 分钟后检查一次，之后每小时检查；距上次备份超过一天且数据库有变化时，用 `VACUUM INTO` 写一份快照到备份目录（先写 `.partial` 再改名），保留最近 14 份。
- 不要把正在使用的数据库文件本身放进 iCloud / Dropbox 同步目录：同步工具会在写入途中复制 `-wal` 文件，可能弄坏数据库。只同步备份副本。
- 恢复：停掉服务，删掉 `.local/` 里的 `lingoflow.db`、`-wal`、`-shm`，把某份备份复制成 `.local/lingoflow.db`。

## 给 AI / Agent 的工作指令

- 这个项目是个人英语学习工具。做功能时优先考虑学习体验、低摩擦复习、内容沉浸和长期数据积累。
- 不要把界面做成营销页、课程平台或企业 SaaS 风格。学习室和 dashboard 应该安静、直接、可反复使用。
- 涉及 AI 功能时，重点是辅助英语学习：字幕润色、词汇解释、语法说明、听写反馈、复习提示等。
- AI 输出应尽量可检查、可编辑、可保存。不要把不可控的大段生成内容直接写入数据库，除非用户明确确认。
- 词汇解释和字幕润色要保留用户手动修正的空间。用户自己的听写、标注、释义和复习记录比自动生成结果更重要。
- 处理学习内容时默认目标语言是英语。界面支持多语言，但学习对象主要是英文视频和英文字幕。
- 不要把用户的真实密钥、cookie、视频隐私信息或学习记录写进文档、日志或示例。
- 如果一个改动会影响数据库结构、用户数据保存方式或已有学习记录，先确认迁移路径和兼容性。
- 不做“批量用 AI 修字幕”。字幕错误在查词时顺带纠正：查询会把选区对齐到真正的表达，用户也可以手动调整选区。
- 回复用户用中文。

## 重要路径

- `app/[locale]` 是本地化路由。
- `app/[locale]/(app)/dashboard/page.tsx` 是视频库 dashboard。
- `app/[locale]/(app)/video/[id]/page.tsx` 加载主学习室。
- `app/[locale]/(app)/video/[id]/cinema/page.tsx` 加载字幕剧场模式。
- `app/actions` 放 server actions，例如在线视频导入。
- `app/api` 放 API routes，例如本地导入、字幕上传/润色、词汇保存和视频操作。
- `components/study-room` 是主要学习体验。
- `components/transcript`、`components/fill`、`components/scribe` 是不同学习模式的 UI。
- `components/layout` 是应用外壳，例如 header、shell、语言切换和主题切换。
- `lib/db` 是数据库访问 helper：`client.ts`（连接、`queryAll`/`queryOne`/`run`/`runBatch`、JSON 列读写）、`schema.ts`（编号迁移，启动时自动应用）、各表 helper。
- `lib/auth` 是“当前用户”（cookie）helper。
- `lib/pipeline/transcription-pipeline.ts` 协调字幕获取和 AI 润色。
- `lib/services/subtitle-fetcher.ts` 按视频来源获取字幕。
- `lib/video-providers` 是播放器 provider 实现。
- `lib/study-room/study-video-data.ts` 加载学习页需要的数据。
- `messages/*.json` 是多语言 UI 文案。
- `lib/db/schema.ts` 是当前数据库 schema（迁移列表）；`supabase/migrations` 只是旧 Supabase 时代的历史，已不再使用。
- `components/study-room/cinema-room.tsx` 是字幕剧场；选词查询的状态在 `hooks/use-cinema-lookup.ts`，卡片在 `lookup-card.tsx`。
- `lib/utils/subtitle-tokens.ts`（字幕分词、`{s, w, t}` token 位置）和 `lib/utils/selection-context.ts`（选区的句子/上下文、把 AI 返回的表达对齐回字幕）。
- `components/dictionary` 是随手词典（全局，按 D 打开；`dictionary-provider.tsx` 管打开状态和打开时暂停视频）。
- `lib/utils/word-timing.ts` 用 YouTube ASR 的逐词时间把字幕切成句子（`subtitle-aligned`）；已有视频可通过 `/api/transcripts/resegment`（`lib/db/resegment.ts`）重切，会同步搬动已保存的选词和查询位置。
- `lib/ai/features.ts` 是应用内 AI 调用的开关。

## 产品概念

- 支持的视频来源是 `youtube`、`bilibili`、`local`，定义在 `types/video.ts`。
- 学习模式包括 CC 字幕、Echo Scribe、填词模式和字幕剧场。
- 字幕由带时间戳和文本的 `TranscriptSegment` 数组表示。
- 字幕质量（`transcripts.quality`）：`subtitle-raw` 原始抓取；`subtitle-aligned` 用逐词时间重新切句（YouTube 自动字幕默认如此）；`subtitle-enhanced` AI 润色过；`audio-transcribed` 预留但尚未实现。读取时取质量最高的一份，写入时不会用低质量覆盖高质量。获取失败记在 `status = 'failed'`。
- Bilibili 视频可以在没有字幕的情况下先保存，之后用户可在学习页手动上传字幕。
- 用户词汇、标注、进度和听写内容与共享视频/字幕记录分开保存。
- 字幕剧场支持选词查询：点击单词、拖动或 Shift+点击（可跨行）选短语、⌘/Ctrl+点击选不连续的词；查询结果自动保存到 `user_lookups`（每次出现一行，含 token 位置、时间戳、上下文和该语境下的释义，可编辑/删除）。AI 发现选区不是完整表达时（如只选了 set，实际是 set the scene）会自动扩展并提示，可撤销；用户也可以手动调整选区后保存或重新查询。用户手改过的记录 `user_edited = 1`，AI 不会再覆盖。`user_vocabulary` 作为按原形去重的词条表（`kind`、`components` 记录短语的组成原形）。词形→原形用 `data/ecdict/lemma.en.txt`（`lib/lexicon/lemma.ts`）。

## 数据流程

在线视频导入流程：

1. `app/actions/import-video.ts` 使用 `parseVideoUrl` 解析 URL。
2. 检查数据库中是否已经存在该 external video id。
3. 并行获取视频 metadata 和运行 `runTranscriptionPipeline`。
4. 将视频记录保存到 `videos`。
5. 如果字幕可用，则 upsert transcript。
6. 重定向到 `/{locale}/video/{videoExtId}`。

学习页流程：

1. `loadStudyVideoData` 加载视频 metadata、字幕 segments、已有释义、CC 选词和听写 HTML。
2. 页面渲染 `StudyRoom`。
3. `StudyRoom` 协调视频播放、字幕同步、标注、词汇 review、字幕上传/润色和学习模式状态。

## 编码约定

- 保持现有 App Router 和 server/client component 边界。
- 使用 `@/` 路径别名导入。
- 面向用户的文案放在 `messages/en.json`、`messages/ja.json`、`messages/zh.json`；新增 UI 文案时三种语言都要更新。
- 优先使用 `lib/db`、`lib/api` 和 `lib/utils` 中已有 helper，避免重复写 SQL 或解析逻辑。SQL 一律用 `?` 参数，不要拼接用户输入。
- 数据库变化通过在 `lib/db/schema.ts` 末尾追加新的编号迁移处理，不要修改已发布的迁移。SQLite 约定：id 为 UUID 文本，时间为 ISO-8601 UTC 文本，JSON/数组存为 JSON 文本，布尔为 0/1。
- 注意共享数据和用户私有数据的区别。共享视频/字幕记录不应意外覆盖用户自己的听写、词汇或进度。
- 不要假设每个视频都有字幕。Bilibili 和本地视频可能在用户上传字幕前是不完整的。
- 新增视频来源时，需要同时更新 `types/video.ts`、URL 解析、metadata 获取、字幕获取、provider/player、dashboard 标签，以及 `videos.source_type` 的 CHECK 约束（新增迁移）。
- 修改前端学习流程时要检查桌面和移动端布局。学习室是高密度工具界面，应优先保持控制清晰，而不是做成营销页风格。
- 仓库里可能有用户的其它未提交改动。不要回滚这些改动。

## Agent 工作流程

- 用 `.claude/launch.json` 里的 `lingoflow-dev`（3100 端口）做开发验证。用户自己的服务通常跑在 3000 端口并使用 `.next`：**不要往 `.next` 里 `next build`**，要验证生产构建时临时把 `distDir` 改成别的目录（例如 `.next-verify`），构建完恢复 `next.config.ts` 和 `tsconfig.json`（build 会改写后者），并删掉临时目录。
- 每组改动在功能分支上做、自测、提交；**合并进 main 前先问用户**（用户会说“合并进 main”）。不要 push，除非用户要求。
- 浏览器验证时真实的 AI 查询会消耗用户的 Claude 额度，能用拦截 fetch 或直接调 API 验证的就不要多查；测试产生的查询、词条、标注要删掉。
- 改完运行 `npx tsc --noEmit`、`npm run lint`、Prettier。

## 当前备注

- `wip/` 是只留在本地的工作文档（已加入 `.git/info/exclude`，不进 git）：`wip/README.md` 是索引，`wip/inbox.md` 是用户随手记的问题和想法，`wip/topics/` 是进行中的话题（讨论、决定、做到哪一步），`wip/archive/` 是做完的话题。开始一个话题前先看对应文件；做完要更新状态。
- `TODO.md` 记录开发者的个人想法，不需要参考。
- `README.md` 保持简洁；本文件是给 agent 使用的操作说明。
