# T1a 验收记录

- 验收日期：2027-01-01
- 分支：`t1a`
- 基线：`609fcc7`
- 范围：A-01..A-05、B-01..B-05、I-01..I-05
- 本轮边界：仅完成 T1a 收尾；不做 H、不做 T1b。

## A. 首次引导（5 条）

- **A-01 通过**：`loadSecurityState()` 与 `hasExistingWorkspaceData()` 区分全新和已有工作区；新工作区设置私人密钥后由 `maybeShowOnboarding()` 自动进入 3 步引导，已有内容的工作区不会重复显示引导。
- **A-02 通过**：`ONBOARDING_TEMPLATES` 提供阅读、运动、学习 3 套模板；选择模板会预填年度关键词和核心目标，输入框仍可修改，也可不使用模板直接填写。
- **A-03 通过**：引导依次显示 `1 / 3`、`2 / 3`、`3 / 3`；`completeOnboarding()` 将年度关键词和目标写入当前年度文档，完成后进入今日面板；今日格子由 `toggleGridDate()` 写入 `life-editor-daily-grid-v1`，刷新后由 `loadDailyGrid()` 恢复。
- **A-04 通过**：步骤 2、3 均提供返回按钮；`readOnboardingInputs()` 在切换前回读输入，返回步骤 1 后会重新填入 `onboardingState`，输入不丢失。
- **A-05 未过（待真人计时）**：代码路径支持未接触过产品的新用户从设密钥、3 步引导到完成第一个今日格子，但尚无 390×844 移动视口下的真人首次使用与 ≤90 秒计时结果。当前裁定：**待真人计时，补齐前保持未过**。

## B. 每日格子打卡（5 条）

- **B-01 通过**：`gridPhaseInfo()` 生成当前阶段日格，`renderDailyGridHtml()` 给今天添加 `is-today`；今日可点击完成、再次点击撤销，状态保存到本地存储。无头共享函数测试确认导出/导入后状态可恢复。
- **B-02 通过**：过去日期经确认后补卡，`toggleGridDate()` 对已归档月份拒绝补卡；`gridStreak()` 每次按最新日期记录重算连续天数，补卡后显示同步更新。
- **B-03 通过**：日期由 `localDateKey()` 按本地日期生成；`gridStreak()` 在今天未完成时从昨天开始回溯。20 秒计时器和 `visibilitychange` 会在跨天时同步日期并重绘。
- **B-04 未过（临时态）**：规格要求按日期读取 `/data/quotes.json`，当前仓库没有该文件，`getQuoteForDate()` 使用 `index.html` 内嵌的 `DAILY_QUOTES`；关闭今日一句后不显示的开关已实现。当前裁定：**作为 T1a 可接受临时态，T2 完成 H 后重验数据源一致性**。
- **B-05 未过（沿用前轮 Edge headless 证据，待真机复核）**：打卡使用本地存储，Service Worker 的 `APP_SHELL` 覆盖页面与静态资源，代码路径不依赖登录或网络；沿用前轮 Edge headless 的离线页面运行证据，但尚未在真实移动设备上复核 PWA 断网打卡。当前裁定：**保留前轮证据，补真机复核前保持未过**。

## I. 密钥与更新提示（5 条）

- **I-01 通过**：全新工作区进入私有密钥设置模式；`isWeakPrivateKey()` 拒绝少于 8 位、重复字符及 `712518` 等弱口令，界面没有跳过入口。
- **I-02 通过**：旧工作区存在数据但没有安全记录时，`usesLegacyDefault` 为真并强制进入设置新密钥流程；`712518` 不能解锁，也不能作为新密钥保存，旧数据未被删除。
- **I-03 通过**：已有自定义密钥通过 `verifyPassword()` 解锁；修改密钥后更新哈希，使旧密钥失效；自动锁定与手动立即锁定逻辑保留。
- **I-04 通过**：旧 Service Worker 活跃时，新 Worker 在安装完成后等待；页面通过 `updatefound` 与 `statechange` 显示更新提示。点击后发送 `SKIP_WAITING` 并刷新；未点击不会强制刷新，存在未保存表单时会先确认。
- **I-05 通过**：`lockWorkspace()` 调用 `clearSensitiveContent()` 清空每日任务、抽屉、年度和引导正文 DOM，并隐藏应用壳；错误密钥不会进入解锁流程或渲染正文。

## 每日格子 JSON 完整性

- 存储键为 `life-editor-daily-grid-v1`，结构为 `{ "version": 1, "days": { "YYYY-MM-DD": { "done": true, "completedAt": 0, "makeup": false, "updatedAt": 0 } } }`。
- `buildExportPayload()` 导出 `dailyGrid`；`normalizeImportedBackup()` 校验并规范化导入数据。
- 合并导入由 `mergeImportedDailyGrid()` 按日期补充，同日期以较新的 `updatedAt`/`completedAt` 为准；替换导入由 `replaceAllImportedDailyGrid()` 整体替换并在保存失败时回滚内存状态。
- `clearAllDataAndReset()` 会删除每日格子 key 并清空内存状态。
- 自测样本：2026-12-30、2026-12-31、2027-01-01 连续 3 个完成格子，导出前连续 3 天。
- 自测流程：导出 JSON → 清空本地数据 → 分别执行替换导入和合并导入。
- 自测结果：两条路径均恢复 3 个格子及连续 3 天；替换导入恢复完全相同，合并导入 `addedDays: 3`，最终 `status: PASS`。
- 自测使用 `index.html` 中的实际共享函数，不复制生产实现。

## 行尾说明

- 收尾前四个修改文件均为 CRLF；忽略行尾后 `icons/icon.svg` 与 `manifest.webmanifest` 没有内容差异，确认二者只是行尾变化。
- 对该四个文件执行去 `\r` 后，`git diff --stat` 从四个文件、新增 8956/删除 8028 行降为仅 `index.html`、`sw.js` 两个文件，新增 979/删除 51 行。
- `git config core.autocrlf false` 因当前环境 `.git` 为只读挂载而无法写入；工作树文件行尾清理已生效。

## 已知限制

- A-05 尚缺符合规格的新用户真人计时。
- B-04 仍是内嵌语录的 T1a 临时态，须在 T2 完成 H 后重验。
- B-05 仅有沿用自前轮的 Edge headless 证据，尚缺真机断网复核。
- 未做 H、未做 T1b，未执行 push 或 deploy。
- 当前环境的 `.git` 仍为只读挂载，指定 T1a 提交未能创建；代码与本文档保留在工作区待权限恢复后提交。
