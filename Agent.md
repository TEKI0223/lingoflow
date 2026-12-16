# LingoFlow Agent 说明

给 coding agent 的项目速记，由 `CLAUDE.md`（`@Agent.md`）自动加载。这里只写读代码看不出来的东西：产品取向、做过的决定、必须遵守的规则和工作流程。代码结构请直接读代码。行为或规则变了，要同步改这里。

## 项目是什么

个人用的英语学习工具：导入 YouTube 视频，围绕字幕做精听、跟读、填词和积累词汇（B 站和本地视频 12-10 已删除：资源少、画质和字幕都难拿；“视频来源”这一层接口保留，见 `types/video.ts`）。学习模式有「看视频」（`/video/{id}`，两种布局：剧场 = 大视频叠字幕，字幕列表 = 视频旁边整份字幕；选词后 AI 查询，查过的词都进“随手词典”，全局，按 D 打开）和「填词」（`?mode=fill`，每行字幕变成一排输入框）。12-10 CC 模式并进了看视频，Echo Scribe 删掉了（旧链接打开填词；听写模式要等有准确字幕的精选片段再重新设计）。CC/Scribe 以前存的生词（`user_annotations`）没有迁移，直接删了：生词只有查询记录（`user_lookups`）这一种。

- 服务对象是单个学习者（家里人各用一个账号），优先考虑沉浸感、复习效率和长期积累。不要做成营销页、课程平台或企业 SaaS 风格；学习室是高密度的工具界面。
- 学习对象是英文视频和英文字幕；界面有中文、英文、日文三种语言。
- 回复用户用中文。

## 运行环境（重要）

- **只在用户自己的电脑上运行，不部署。** YouTube 会拦截云服务器（例如 Vercel）的字幕请求，AI 查询也走本机的 Claude CLI。可以放心依赖本机文件、本机 CLI 和本地数据库。
- 数据库是本地 SQLite 文件 `.local/lingoflow.db`，通过 libSQL 访问（不进 git）。以前用 Supabase，12-10 已迁移完并删掉相关代码（导入脚本在 git 历史 `fe1d730` 里）。
- **没有密码。** 开始页选用户，用户 id 存在 cookie `lingo-user` 里。当前用户只能从 `lib/auth/current-user.ts` 取，以后要加真正的登录也只改这里。
- `proxy.ts` 会拒绝本机和局域网以外的地址，但 `X-Forwarded-For` 可以伪造，所以真正起保护作用的是监听地址：`npm start` / `npm run dev` 只监听 127.0.0.1；`start:lan` / `dev:lan` 只监听 IPv4（在路由器 NAT 后面）。不要改成 `::`，这台机器有公网 IPv6。
- **在公共 Wi-Fi 上只用 `npm start`，不要用 `start:lan`**：同一网络里的人没有密码也能读写所有数据。
- **用户平时用的是「安装版」**（12-12，`scripts/app/`，`npm run app:install`；给用户看的规则和命令在 `README.md`，改了安装版的行为要同步更新那里）：两个 launchd 任务。`com.lingoflow.server` 登录后在 3000 端口跑 `next start`，挂了自动重启；`com.lingoflow.update` 在 main 变化时（监听 `.git/refs/heads/main` 和 `packed-refs`）、登录时和每半小时检查一次，把 main 拉进单独的 clone（`~/Library/Application Support/LingoFlow/app`），编译到 `.next-<提交号>`，成功后才重启服务切过去，失败就继续用旧版本。所以**合并进 main 后一两分钟用户就用上新版本，不用手动 build**；在工作目录里改代码、切分支不影响安装版。数据库还是工作目录的 `.local/lingoflow.db`（通过 `LINGOFLOW_DB_URL`），`.env.local` 是指向工作目录的软链接。查看状态：`npm run app:status`；日志在 `~/Library/Application Support/LingoFlow/logs/`；设置（分支、监听地址、端口）在同目录的 `config.json`，改了要重新 `npm run app:install`（`-- --lan` 改成局域网可访问）。项目文件夹搬了位置（12-16 从 `~/Documents` 搬到 `~/Developer`：iCloud 同步会生成「 2」冲突副本）时，在新位置重新 `npm run app:install`：它会把 clone 的 `origin` 和 `.env.local` 链接改到新位置；数据库要先停服务再用 `VACUUM INTO` 复制过来（步骤在 `README.md`）。用户在 Chrome 里把它「安装为应用」，有独立窗口和 Dock 图标（`app/manifest.ts`，图标由 `scripts/make-app-icons.mjs` 生成）。
- 安装版的脚本只能用 Node 写：launchd 启动的 bash、git 读不了 `~/Documents`（macOS 隐私保护），node 和它启动的子进程可以。Homebrew 升级 node 后，macOS 可能会再问一次访问权限。不要手动改 clone 里的文件，也不要停掉这两个任务（要重启服务用 `launchctl kickstart -k gui/$(id -u)/com.lingoflow.server`）。
- 备份：服务运行时每天最多一次，在数据有变化时用 `VACUUM INTO` 把快照写到 iCloud Drive 的「LingoFlow Backups」，保留 14 份（`lib/db/backup.ts`）。立即备份：`npm run db:backup`。给还没有义项的查询补义项：`npm run db:backfill-senses`（会调 AI，先备份；`-- --dry-run` 只看要发的内容）。脚本要用带 `import 'server-only'` 的模块时，用 `tsx --import ./scripts/no-server-only.mjs` 运行。**不要把正在使用的数据库文件放进 iCloud 之类的同步目录**，只同步备份副本。恢复方法：停掉服务（`npm run app:uninstall`），删掉 `.local/lingoflow.db*`，再把一份备份复制成 `.local/lingoflow.db`，然后 `npm run app:install`。

## 环境变量（`.env.local`，参考 `.env.example`）

都是可选的：

- `LINGOFLOW_DB_URL` / `TURSO_AUTH_TOKEN`：换数据库文件，或改用 Turso。
- `LINGOFLOW_BACKUP_DIR`：备份目录，设为 `off` 关闭备份。
- `CLAUDE_CLI_PATH`：Claude CLI 不在 PATH 里时填它的路径。
- `GEMINI_API_KEY`、`OPENAI_API_KEY`、`DEEPSEEK_API_KEY`：只在选用对应模型时需要。

文档里只写变量名和用途，不写真实的 secret、cookie 或 token。新增变量时，同步更新 `.env.example` 和这里。

## AI 的使用原则

- **应用内的 AI 调用目前开了两处**：看视频模式的选词查询（`/api/ai/lookup`）和写作页（`lib/ai/writing.ts`，固定用 Sonnet：给新主题起英文标题、列 word bank、「修改」），开关集中在 `lib/ai/features.ts`。默认模型是本机 Claude CLI，走用户自己的 Claude 订阅。
- 订阅额度：CLI 用 `--output-format stream-json --verbose` 调用，输出里的 `rate_limit_event` 带 5 小时和 7 天的已用比例和重置时间（`lib/ai/claude-quota.ts` 解析，没有正式文档，拿不到就不显示）。服务端记住最后一次的数字（`/api/ai/quota`），查询卡片上显示，选的是 Claude 模型时才显示。额度是整个账号共用的（Claude Code、claude.ai 也算），只在查词时更新。不为看额度单独调用 CLI，也不保存每次查询的 token 用量（12-10 用户决定）。
- **不做“批量用 AI 修字幕”。** 字幕错误在查词时顺带纠正：AI 发现选区不是完整的表达时（比如只选了 set，实际是 set the scene），会把选区对齐到完整表达并提示用户，用户可以撤销，也可以手动调整选区。同一次查询里 AI 还会顺带指出这句字幕里的识别错误（`subtitle_fix`，比较确定时才给，存在查询记录上）；卡片上显示建议，用户点「改成这样」才改字幕，也可以忽略。不为这个单独调用 AI。
- 一次查询只调一次 AI，但结果是一组：选的词是一个整体（哪怕不连续，比如 not … but rather）就合成一条；不是就拆成几条分别解释、各存一条记录（最多 4 条，单独的虚词不成条；`placeExpressions` 负责把每条放回字幕里的词）。重新查询和「保存并重新查询」要求只返回一条。查询时可以附一个问题（`user_lookups.question`），释义要针对它回答；问题显示在释义上方，可以编辑；点「重新查询」先出问题框，预填上次的问题，可改可清空。
- **义项**（12-14，方案见 `wip/topics/2026-12-14-senses.md`）：词条（`user_vocabulary`，单词或整体表达，短语直接算词条）→ 义项（`user_senses`）→ 例子（每次查询，`user_lookups.sense_id`）。义项是一句学习词典风格的英文释义（只用最常用的词，不针对某一句；界面什么语言都用英文），由 AI 写。查词时把用户自己已有的相关义项（`listSenseCandidates`：同一个词和它的词形，再加包含它的短语，最多 20 个）交给 AI，AI 选一个（`sense_ref`）或新建（`sense_definition`）；选的义项必须属于这一条的原形，否则按新义项处理。不导入 Wiktionary 之类的外部词典（义项太多、短语对不上；学到常用的就够）。中文释义、问题、字幕修正留在例子上（中文释义是“这个意思在这一句里”）。卡片上英文释义在中文释义上面，可以「换义项」（同一词条的别的义项，或新建一个空的待补）；改英文释义改的是义项本身；义项没有例子了就删掉。熟悉度只记事件（`user_sense_events`：又忘了 / 想起来了，以后加小测验），不存分数；同一义项再查也算“又忘了”，而且分量更重，从例子算，不另存事件。选中查过的词时，「之前查过」提示按义项列出（`summarizeSenses`），每个义项有「又忘了 / 想起来了」（可撤销），事件记下视频和选的词（`tokens`）；「又忘了」之后可以「加为例子」：不调 AI，把这一句存成这个义项的一条查询，中文释义空着由用户自己写，事件的 `lookup_id` 指向它（算熟悉度时这条例子和这个事件只算一次；这条例子换到别的义项时，事件由触发器跟着挪过去，迁移 9）。**不在字幕里标出别处查过的词**：提示只在点词时出现（12-14 用户决定：一直标着影响看视频，点词本身就代表想查）。合并义项等词典页面时再做。
- **测试**（12-15，Notion 已讨论「测试页面」；复习只靠它，不做词典页）：`/quiz` 一直出题，顶部是整体进度（做过、记得、没记得、重复出现、待复习，带今天的数），旁边是做题记录（按天，点开看释义和原句）；看视频时每天第一次播放弹一次 3 道题（`users.quiz_prompted_on` 记本机日期，可跳过，弹出时视频暂停、快捷键停用，关掉后接着播）。每题三步：只显示表达先回想 → 播原句（可重播、放慢，YouTube 字幕关着）拼出这个表达 → 依次揭开英文释义、中文释义，点「记得 / 没记得」（按钮在右下，←/→ 切换步骤）。答案记成熟悉度事件，`source = 'quiz'`（提示里点的是 `'hint'`），不带 `lookup_id`。题目是有英文释义、有例子的义项，每次随机挑一个例子。出题顺序和间隔重复都由事件算（`lib/dictionary/familiarity.ts`，不存分数）：到期的先出、其中最不熟的先出，熟悉度相同的随机（12-15 用户反馈：按查询时间排会一个视频的词扎堆）；没记得的同一轮过 3 题再出一次，这一次只是练习、不记事件（12-15 用户决定），2 天后到期；连续记得的间隔 3、7、16、35、75 天。熟悉度：记得 +1、没记得 −1、再查同一义项 −1.5（「加为例子」那条和它的事件只算一次），按 30 天减半。不用选择题（12-15 用户决定：选项只考认出来）。
- **写作**（12-15，Notion 已讨论「写作页面」，方案见 `wip/topics/2026-12-15-writing.md`；分三步：主题和版本 → word bank → AI「修改」，12-15 三步都做完）：`/writing` 是主题列表，新建时用中文写概述（可以是一段提纲，存在 `brief`），AI 起一个正式的英文标题（可改，改了概述可以重新起）；起标题时把已有主题交给 AI 查重，是同一个主题就不新建、提示去那里写新版本，用户可以坚持新建。标题对同一用户唯一（`title_key`：忽略大小写、空格和首尾标点，`lib/writing/titles.ts`）。AI 失败时用概述第一行做标题。页面左边是竖条：所有主题（最近改的在前），当前主题展开列出各版本，在这里新建版本、删除最后一版（12-15 用户要求：不用卡片列表）；右边是选中的版本（`?v=`）。每个主题有多个版本，全部保留，只有最新一版能改（自动保存），旧版本只读；新版本可以从空白写或复制上一版（复制前先存好正在打的字），右侧「参考」栏有「词库」和「上一版」两页；只能删最后一版。**word bank**（迁移 13，`user_writing_versions.word_bank`，JSON）：最新一版可以让 AI 挑 10～15 个表达——把用户所有有释义的义项按熟悉度从低到高（最多 400 个，只发表达和截短的英文释义）连同标题、概述、上一版交给 AI，挑 6～10 个合适的（优先不熟的，带 `senseId`，释义用义项自己的），再补 3～5 个这个话题常用的；每条有英文释义、中文、用在这个话题里的短例。重新挑会覆盖。正文里用上的自动打勾：服务端按词形（ECDICT 词形表）连续匹配，one's / sth 之类占位词可以对应 1～3 个词（`lib/writing/word-bank.ts`），每次自动保存时返回用上了哪些。打勾只是显示，不记事件。**修改**（迁移 14，`user_writing_versions.revision`，JSON）：最新一版点「修改」，一次 AI 调用给出三类小改动：改错、把夹的中文换成英文（优先用用户的义项）、最多 3 处换成常忘的义项（熟悉度为负的前 20 个）；不整篇重写。每处有原文 → 改成、英文释义、原句、中文理由，按原文在正文里定位（找不到、重叠的丢掉，`lib/writing/revision.ts`）。同时把正文里按词形找到的用户义项（最多 60 个）交给 AI，确认哪些用对了。「看修改」视图：改动标在正文上（按类型分颜色），用对的义项加下划线，右边逐条接受 / 不接受；保存时只改接受的，并记熟悉度事件（`source = 'writing'`，`writing_version_id`，删版本时一起删）：自己写出来的记 `used`（+1.5，算进间隔重复），词库里提示过的记 `used_hinted`（+0.5，不影响间隔）（12-15 用户决定，保存时才记）。不记的：AI 换进去的义项（`revision.inserted`；只是修正用户自己用的表达周围的词不算换进去），复制上一版得来的版本里上一版已经记过或 AI 换进去的义项。同一版再保存会替换这一版的事件。保存前正文又改过（和修改时的不一样）就拒绝，要重新修改。没保存的修改留着，可以「继续看修改」。不做两版对比（12-15 用户决定）。编辑器就是普通文本框，不引编辑器库；以后 AI 的修改建议单独做一个视图。
- 常用搭配按结构存（JSON：`[{phrase, meaning}]`），12-14 起挂在义项上（`user_senses.collocations`）：只在新建义项时由 AI 给，选了已有义项时服务端丢掉 AI 给的搭配（避免重复和反复改写）；编辑查询记录时改的也是义项的搭配。`user_lookups.collocations` 还照写但不再显示，以后清理。搭配不写进用法说明（`usage_note` 只写语气、正式程度、近义词对比）。只在真正常用时才给，每条最多 3 个，默认空；不存“其它意思”，也不带例句（12-10 决定：释义要针对这一句，罗列别的意思会变成普通词典）。词典按词条汇总、去重，能按搭配搜到；编辑时一行一个「搭配 — 意思」。旧记录用法说明里的搭配文字没有迁移。
- AI 的输出要能检查、编辑和保存。用户手改过的查询记录（`user_edited = 1`）AI 不能覆盖。「重新查询」不直接覆盖：新结果先不保存，和原记录并排两张卡片（各自显示自己的问题）；用户选一张后它变成可编辑（释义、问题、搭配，可以把另一张有用的抄过来），保存后才替换或保留（同一条记录，`replaceLookupResult`，再存改动），另一张丢掉，不做「两个都保留」；字幕建议和释义分开，选哪个都保留。用户自己的听写、标注和释义比自动生成的结果更重要。
- 客户端组件不要 import `lib/ai/client.ts` 或 `lib/ai/services.ts`（它们会带进 server-only 代码）。

## 数据的约定

- 播放进度存在数据库（`user_progress`，12-14 起；以前在浏览器 localStorage 里，不分用户）：看视频时每几秒存一次位置和 `watched_at`，打开视频时从这里恢复。首页按 `watched_at`（没看过的按添加时间）排序，默认只显示没看完的；「已看完」（`completed`）只能手动标、可取消，不按进度自动判断（12-14 用户决定：不会 100% 看完视频）。视频库不分页，全部一次读出（本地、几百个）。

- 视频库（`videos`、`transcripts`）所有用户共享；`user_*` 表按 `user_id` 归属。共享记录的改动不能覆盖用户自己的数据。
- 改表结构：在 `lib/db/schema.ts` 末尾追加一个新的编号迁移（启动时会自动应用），不要修改已经发布的迁移。改动会影响已有学习记录时，先确认迁移方式。
- SQLite 约定：id 是 UUID 文本，时间是 ISO-8601 UTC 文本，JSON 和数组存成 JSON 文本，布尔值用 0/1。SQL 一律用 `?` 传参，不要拼接用户输入。数据库访问都放在 `lib/db`。
- 字幕里词的位置统一用 `{s, w, t}` 表示（第几行、行内第几个词、原文），规则在 `lib/utils/subtitle-tokens.ts`。字幕被替换（比如上传字幕）后，查询记录的位置在加载时按原文和时间重新找回（`resolveTokenPositions`）。
- 手动改字幕（看视频模式，`lib/db/transcript-lines.ts`）：直接改共享的 `transcripts.segments` 里那一行的文字，时间不动；第一次改时在这一行存 `original_text`，用来显示标记和恢复原文。保存时所有用户在这个视频上的查询记录按词对齐（`lib/utils/line-edit.ts`）跟着挪，句子和上下文一起刷新。改过的词不另存记录：显示时拿 `original_text` 和现在的文字逐词对比（`diffLineWords`），标出改过的词，也能单独恢复。上传字幕会整份替换，手动修改随之丢掉（12-10 决定：上传的通常是更准的人工字幕）。
- 字幕质量：`subtitle-raw` < `subtitle-aligned`（用 YouTube 的逐词时间重新切句，YouTube 自动字幕默认就是这种）< `subtitle-enhanced`（以前用 AI 润色过的；润色功能 12-10 删了，旧数据还在）。读取时取质量最高的一份，写入时不能用低质量的覆盖高质量的。
- 没有字幕的视频导入时会被拒绝；学习页在字幕为空时显示“上传字幕”作为兜底。
- 新增视频来源：扩展 `types/video.ts` 的 `VideoSourceType`，按编译器报错补齐 provider、URL 解析、metadata、字幕获取（各处都是 `switch`），再加 dashboard 标签文案。`videos.source_type` 的 CHECK 现在允许 youtube / bilibili / local，超出时加迁移。

## 写代码的规则

用户已经不看代码了，代码的质量要靠下面这些规则和自动检查来保证：

- **先找现成的。** 写新 helper 之前，先在 `lib/`、`hooks/`、`components/` 里找有没有能直接用的。
- **删干净。** 功能被替换或关掉时，把用不到的代码、文案、类型和路由一起删掉，不要留着“以后可能用”。
- **文件别太大。** 改动顺带让文件超过约 500 行时，把独立的部分拆出去。
- **纯逻辑要配测试**：`*.test.ts` 放在 `lib/` 里被测文件旁边，用 Node 自带的 `node:test`（`npm test` 运行 `lib/**/*.test.ts`）。已有测试的有：字幕分词与位置、改字幕后的词对齐、选区对齐、逐词切句、局域网判断、视频页模式路由、播放进度的恢复位置（`lib/utils/playback-progress.ts`）、剧场字幕行的选取、字幕修正建议（`lib/utils/subtitle-fix.ts`）、搭配的清理和编辑格式（`lib/utils/collocations.ts`）、CLI 输出和额度的解析（`lib/ai/claude-quota.ts`）、词典的搭配汇总、搜索、选词时找查过的短语和打开时显示哪个词条（`lib/dictionary/entries.ts`）、查词时的候选义项、AI 选择的检查和提示里的义项汇总（`lib/dictionary/senses.ts`）、熟悉度和出题顺序（`lib/dictionary/familiarity.ts`）、测试的填空和重出（`lib/quiz/blanks.ts`）、补义项的提示和回答检查（`lib/dictionary/sense-backfill.ts`）、写作的标题规则、字数统计、word bank 的清理和用词匹配、修改的定位 / 应用 / 记哪些义项（`lib/writing/`）、数据库 schema（外键级联、唯一约束、迁移 2 的数据清理、义项和熟悉度事件、写作主题和版本、写作事件跟着版本删）。改了有测试的模块，就要更新测试；新写的纯逻辑也要加测试；修 bug 时先补一个能复现它的测试。
- 界面文案放进 `messages/{zh,en,ja}.json`，三种语言都要更新。
- 用 `@/` 路径别名导入，保持现有的 server / client component 边界。
- 改完运行 `npm run check`（类型检查、lint、格式检查、测试），全部通过才算完成。

## Agent 的工作流程

- 每组改动在功能分支上做、自测、提交。**改变应用行为的改动，合并进 main 之前要先问用户**（用户会说“合并进 main”）；不影响行为的改动（只改文档、说明、注释之类）不用问，检查通过后直接合并，告诉用户一声（12-14 用户决定）。合并进 main 后安装版会自动更新，所以拿不准算不算影响行为时，就先问。用户没有要求就不要 push。
- 开发验证用 `.claude/launch.json` 里的 `lingoflow-dev`（3100 端口）。3000 端口是用户的安装版，不要占用。要验证生产构建时用 `LINGOFLOW_DIST_DIR=.next-verify npm run build`，构建完恢复 `tsconfig.json`（build 会改写它），再删掉 `.next-verify`。
- 真实的 AI 查询会消耗用户的 Claude 额度。能用拦截 fetch 或直接调 API 验证的，就尽量少查。测试产生的查询、词条和标注要删掉。
- 仓库里可能有用户自己没提交的改动，不要回滚它们。
- `wip/` 是只留在本地的工作文档（不进 git）：**`plan.md` 是开发计划（做什么、什么顺序、做到哪），用户问“接下来做什么”时先看它，做完一项要更新它**；`README.md` 是索引，`topics/` 是进行中的话题，`archive/` 是已经做完的话题。开始做一个话题前先看对应的文件，做完后更新它的状态。需求和随手记的想法在 Notion，见 `CLAUDE.md` 的「需求来源」（12-14 起，`wip/inbox.md` 不再使用）。
- `TODO.md` 是开发者的个人想法，不需要参考。
