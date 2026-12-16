# LingoFlow

个人用的英语学习工具：导入 YouTube 视频，围绕字幕精听、查词、填词，查过的词都进「随手词典」。只在自己的 Mac 上运行，不部署到云上（YouTube 会拦截云服务器的字幕请求，AI 查词走本机的 Claude CLI）。

给 coding agent 的规则和做过的决定在 [Agent.md](Agent.md)。

## 日常使用：安装版

平时用的是「安装版」：一个独立窗口的应用，开机自动在后台运行，main 更新后自动换成新版本。

### 它是怎么运行的

- **两个后台任务**（macOS 的 launchd，登录后自动启动）：
  - `com.lingoflow.server`：在 `http://localhost:3000` 提供应用，崩了会自动重启。
  - `com.lingoflow.update`：main 一有新提交（以及登录时、每半小时）就检查一次，有新版本就编译，编译成功后才切换过去并重启服务。编译失败就继续用旧版本，不会把应用弄坏。
- **单独的一份代码**：安装版用的是 `~/Library/Application Support/LingoFlow/app` 里的一份 clone，只跟着 main 走。在项目目录里改代码、切分支、开开发服务器，都不会影响正在用的应用。每个版本编译到自己的文件夹（`.next-<提交号>`），新版本编译好之前，旧版本照常能用。
- **数据还是同一份**：数据库是项目目录里的 `.local/lingoflow.db`，`.env.local` 也是项目目录里那份（安装版里放的是指向它的链接）。iCloud 自动备份照旧。
- **窗口**：在 Chrome 里打开 `http://localhost:3000`，右上角 ⋮ →「投放、保存和分享」→「安装页面为应用」（有的版本叫「安装 LingoFlow」）。之后从 Dock 或启动台打开，就是一个独立窗口。**一定要用 `localhost`**（或 `127.0.0.1`）安装：用 `zhangdi.local` 之类的地址，Chrome 不认为它安全，装出来的只是带地址栏、标着「不安全」的快捷方式。标题栏的颜色跟着页面的浅色或深色主题。

### 规则

1. **合并进 main 就等于发布。** 合并后一两分钟，关掉窗口再打开就是新版本，不用手动 build 或重启。所以只把确认过的改动合并进 main。
2. **默认只允许本机访问。** 安装版开机就跑，带着电脑去公共 Wi-Fi 时不能开着局域网访问（没有密码，同一网络的人能读写所有数据）。确实需要时用 `npm run app:install -- --lan`，用完改回 `npm run app:install -- --local`。
3. **不要手动改 `~/Library/Application Support/LingoFlow/app` 里的文件**，下次更新会被覆盖。
4. **3000 端口留给安装版。** 开发用 3100 端口（`npm run dev -- --port 3100`，agent 用 `.claude/launch.json` 里的 `lingoflow-dev`）。不要再手动 `npm start` 占 3000。
5. **脚本只能用 Node 写。** 后台任务里的 bash、git 读不了 `~/Documents`（macOS 隐私保护），node 和它启动的程序可以。Homebrew 升级 node 后，系统可能会再问一次能否访问「文稿」文件夹，点允许即可。

### 常用命令

| 命令                                                       | 做什么                                                                                                                        |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `npm run app:status`                                       | 现在跑的是哪个版本、两个任务的状态、最近的日志                                                                                |
| `npm run app:update`                                       | 立刻检查一次更新（不等 main 变化）                                                                                            |
| `npm run app:install`                                      | 安装或更新后台任务；`-- --lan` / `-- --local` 改监听地址，`-- --port <n>` 改端口，`-- --branch <名字>` 跟另一个分支（试装用） |
| `npm run app:uninstall`                                    | 卸掉两个后台任务（clone、编译结果和日志留着）                                                                                 |
| `launchctl kickstart -k gui/$(id -u)/com.lingoflow.server` | 重启服务                                                                                                                      |

- 日志：`~/Library/Application Support/LingoFlow/logs/`（`update.log` 是编译记录，`server.log` 是服务输出）。
- 设置：同目录的 `config.json`（跟哪个分支、监听地址、端口），改完重新 `npm run app:install`。
- 项目文件夹搬了位置（不要放在 iCloud 同步的文件夹里）：先在新位置 `npm run app:uninstall` 停掉服务，把旧位置的数据库复制过来（`sqlite3 旧/.local/lingoflow.db "VACUUM INTO '新/.local/lingoflow.db'"`），再在新位置 `npm run app:install`。安装会把安装版的拉取来源和 `.env.local` 链接一起改到新位置。
- 想强制重新编译当前版本：`node "$HOME/Library/Application Support/LingoFlow/app/scripts/app/update.mjs" --force`。

## 开发

```bash
npm install
npm run dev -- --port 3100   # 开发服务器（只监听本机）
npm run check                # 类型检查、lint、格式检查、测试，提交前要全部通过
```

- 环境变量都是可选的，见 `.env.example` 和 [Agent.md](Agent.md)。
- 改应用图标：换掉 `public/logo/` 里的图，再运行 `node scripts/make-app-icons.mjs`。

## 备份和恢复

- 服务运行时每天最多备份一次（数据有变化时），快照存到 iCloud Drive 的「LingoFlow Backups」，保留 14 份。立即备份：`npm run db:backup`。
- 恢复：`npm run app:uninstall` 停掉服务，删掉 `.local/lingoflow.db*`，把一份备份复制成 `.local/lingoflow.db`，再 `npm run app:install`。
