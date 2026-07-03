# Snowball Words 完整系统设计说明文档（System Design Spec）

> 当前文档基于 2026-06-17 项目代码生成。  
> 目标读者：产品负责人、前端开发、后端开发、设计师。  
> 当前实现形态：`React + TypeScript + Vite` 移动端网页；本地状态主要存储在 `localStorage`；CloudBase 仅作为可选匿名事件写入端。

---

## 1. 产品总览（Product Overview）

### 1.1 Snowball 是什么

Snowball Words 是一个将“滚雪球式词汇记忆方法”线上化的词义记忆工具。

它不是传统的“单词列表 + 测试”产品，而是通过以下低压力链路帮助学习者建立英文词形与中文词义之间的连接：

```text
新词出现
→ 朗读并建立初始印象
→ 只看英文进行累加复述
→ 随机英译中抽查
→ 抽查错词当场回流
→ 训练完成后进入固定阶段复习
```

### 1.2 核心目标

#### 学习体验目标

- 降低背词时的心理压力。
- 避免一上来就要求拼写、造句、发音评分等高负荷任务。
- 让学习者通过短轮次、可完成的训练获得持续感。
- 保留“我太熟了”“我不记得”“下次再背”“记错了”等符合真实学习情境的出口。

#### 记忆机制目标

- 新词阶段建立英文与中文的初始连接。
- 复述阶段用滚雪球机制进行低压力重复。
- 抽查阶段检验“看到英文能否回忆中文”。
- 错词不立即判死，而是在本轮内动态回流。
- 训练完成后的有效词统一进入次日复习，形成跨次记忆闭环。

### 1.3 核心模块拆分

| 模块 | 职责 | 当前主要代码 |
|---|---|---|
| 词书与词组模块 | 提供初中词汇、雅思词汇、词组列表 | `src/data/wordGroups.ts` |
| 词库适配模块 | 定义未来主词条、学习条目、词书成员关系 | `src/data/lexicon.ts` |
| 入口与路由模块 | 首页、主题选择、设置、训练、复习、仓库等页面 | `src/App.tsx` |
| 训练会话模块 | 管理一次训练内的阶段、光标、抽查队列、错词回流 | `src/core/session.ts` |
| 策略模块 | 生成不同滚雪球复述轮次 | `src/core/strategies.ts` |
| 单词状态模块 | 管理训练内单词的多维状态与复述指标 | `src/core/training.ts` |
| 复习调度模块 | 生成 D1/D3/D7/D14/D30/D60 固定复习阶段 | `src/core/reviewSchedule.ts` |
| 今日复习池模块 | 生成今日到期复习队列，处理记得/不记得/下次再背 | `src/core/reviewPool.ts` |
| 本地复习存储模块 | 持久化跨次复习词 | `src/core/retest.ts` |
| 熟词仓库模块 | 持久化“太熟了”的词 | `src/core/warehouse.ts` |
| 匿名事件模块 | 记录训练、按钮点击、复习等匿名事件 | `src/core/analytics.ts`、`src/core/cloudbase.ts` |

---

## 2. 信息架构（Pages & Modules）

### 2.1 页面清单

| 路由 | 页面 | 页面职责 | 当前状态 |
|---|---|---|---|
| `/` | 首页 | 展示 Snowball 主入口、当前词书、今日复习入口、底部导航 | 已实现 |
| `/topics?level=<level>` | 主题 / 词组选择页 | 展示当前词书下的词组，点击进入训练 | 已实现 |
| `/settings` | 学习设置页 | 切换训练模式，进入今日复习和雪球仓库 | 已实现 |
| `/train?strategy=<strategy>&group=<groupId>` | 训练页 | 承载新词、复述、抽查、完成页完整训练流 | 已实现 |
| `/retest` | 今日复习页 | 展示本机到期复习词，进行英译中自评复习 | 已实现 |
| `/warehouse` | 雪球仓库页 | 查看和移出熟词 | 已实现 |
| `/infinite` | 无限雪球页 | 无限模式入口说明 | 仅占位说明，未实现加词训练 |
| `/profile` | Profile | 后续个人记录入口 | 占位 |
| `/wordquest` | WordQuest | 后续 AI 语境使用训练入口 | 占位 |
| `*` | 兜底路由 | 重定向到首页 | 已实现 |

### 2.2 首页模块

首页包含：

- Snowball 品牌视觉区。
- 今日复习卡片：仅当 `buildTodayReviewQueue(loadRetestItems()).length > 0` 时显示。
- 当前词书选择器：目前支持 `初中词汇`、`雅思词汇`。
- 主按钮：`开始滚雪球`，进入 `/topics?level=<currentCatalog>`。
- 次按钮：`无限`，进入 `/infinite`。
- 设置入口：右上角 `...`，进入 `/settings`。
- 底部导航：Snowball / Profile / WordQuest。

### 2.3 页面跳转关系

```text
首次访问 /
→ 三步引导
→ 首页 /

首页 /
→ 开始滚雪球
→ /topics?level=<当前词书>
→ 选择词组
→ /train?strategy=<当前训练模式>&group=<词组ID>
→ 完成页
→ 返回首页 / 或 下一组 /train

首页 /
→ 今日复习卡片
→ /retest
→ 复习完成
→ 返回首页 /

首页 /
→ ...
→ /settings
→ 切换训练模式 / 进入今日复习 / 进入雪球仓库

/settings
→ /warehouse
→ 移出熟词

首页 /
→ /infinite
→ 当前仅说明无限模式机制

首页底部导航
→ /profile 或 /wordquest
→ 当前为占位页
```

### 2.4 训练页内部阶段

训练页不是多个路由，而是在同一个 `/train` 路由中由 `TrainingSession.stage` 控制页面内容：

```ts
type SessionStage = 'introduce' | 'focus-extra' | 'recall' | 'quiz' | 'complete';
```

当前实际 UI 使用：

- `introduce`：新词学习。
- `recall`：累加复述。
- `quiz`：随机抽查。
- `complete`：完成页。

`focus-extra` 类型存在，但当前 UI 主流程没有入口。

---

## 3. 核心学习流程（Main Learning Flow）

### 3.1 一次训练的整体链路

```text
用户选择词书
→ 选择词组
→ 读取当前训练模式
→ 创建 TrainingSession
→ 读取雪球仓库，预先排除熟词
→ 新词逐个出现
→ 每个有效新词完成朗读后进入一次复述轮
→ 全部新词介绍完成后补齐该策略剩余复述轮
→ 进入随机英译中抽查
→ 错词动态回流，直到全部通过或选择下次再背
→ 完成页展示抽查复盘
→ 所有非仓库有效词生成次日 D1 复习状态
→ 返回首页或开始下一组
```

### 3.2 新词学习流程

#### 入口条件

- 当前 `session.stage === 'introduce'`。
- `introCursor` 指向当前词。
- 如果当前词已经在雪球仓库中，会在创建会话时被标记为 `isKnownSkipped = true`，并被自动跳过。

#### 页面展示

- 当前英文词。
- 音标占位区。
- 中文释义。
- 自动播放浏览器英文读音。
- 手动播放按钮。
- `太熟了` 按钮。
- `朗读 3 遍后继续` 按钮。

#### 用户操作

##### A. 朗读 3 遍后继续

```text
点击“朗读 3 遍后继续”
→ 记录 word_reading_completed
→ 当前词加入 activeWordIds
→ 根据当前策略和 activeWordIds 生成计划复述轮
→ 进入当前词对应的主复述轮
```

##### B. 太熟了

```text
点击“太熟了”
→ 首次点击弹出确认提示
→ 写入 localStorage 雪球仓库
→ 当前词标记 isKnownSkipped = true
→ 不加入 activeWordIds
→ 不进入复述
→ 不进入本轮抽查
→ 不进入次日 D1 复习
→ introCursor 前进到下一个非仓库词
```

### 3.3 累加复述流程（Snowball 机制）

#### 复述页目标

让用户只看英文，回忆中文意义。

#### 页面展示

- 顶部进度条。
- 本轮词序条。
- 当前复述词英文。
- 当前词中文提示按钮：`提示 / 已提示`。
- `跳过` 按钮。
- `继续` 按钮。

#### 复述轮生成

复述轮由 `buildPlannedRounds(strategy, wordIds)` 生成。

| 策略 | 用户端命名 | 轮次规则 |
|---|---|---|
| `baseline` | 内部测试 | `1`、`1-2`、`1-2-3` ... |
| `reverse-balance` | 微痛模式 | 先正序雪球，再反向补齐：`10`、`10-9` ... `10-...-2` |
| `sliding-window` | 无痛模式 | 固定三词窗口：`1`、`1-2`、`1-2-3`、`2-3-4` ... |
| `spaced-queue` | 内部测试 | 每词在加入当轮、隔 1 个完整轮次、再隔 2 个完整轮次出现，共 3 次 |

当前用户设置页只暴露：

- 无痛模式：`sliding-window`。
- 微痛模式：`reverse-balance`。

#### 复述推进

```text
进入复述轮
→ currentRoundTemplate 保存原始计划轮
→ currentRound 根据单词状态过滤掉仓库词和复述跳过词
→ currentRecallWordId 指向当前词
→ 用户可打开中文提示
→ 点击继续
→ completedRounds 追加 [当前词]
→ recallCursor 前进
→ 本轮结束后：
   - 如果还有新词未介绍，回到 introduce
   - 如果新词都介绍完，进入剩余补充复述轮
   - 如果没有剩余复述轮，进入 quiz
```

#### 复述跳过

当前规则：

```text
点击复述页“跳过”
→ 二次确认
→ 当前词 isRecallSkipped = true
→ 当前词 wasRecallSkipped = true
→ 从后续复述 currentRound 中过滤
→ 仍保留在词序条中，以灰色删除线状态展示
→ 仍进入本轮抽查
→ 不自动进入雪球仓库
→ 不因复述跳过自动进入复习池
```

#### 复述恢复

```text
点击词序条中的已跳过词
→ isRecallSkipped = false
→ 当前复述轮重新计算 currentRound
→ 该词从当前轮可用位置重新参与
→ spaced-queue 策略下会根据错过次数追加 recoveryRounds
```

### 3.4 抽查流程

#### 抽查池生成

```text
抽查池 = 所有 !isKnownSkipped 的词
```

说明：

- 新词阶段放入雪球仓库的词不抽查。
- 复述阶段跳过的词仍抽查。
- 抽查顺序随机。

#### 第一轮抽查

第一轮只提供：

- `我记得`
- `我不记得`

第一轮不提供 `下次再背`。

##### 点击“我记得”

```text
点击“我记得”
→ 暂记为 remembered
→ 展示中文释义
→ 显示“记错了”按钮
→ 如果继续，进入下一词
```

##### 点击“记错了”

```text
点击“记错了”
→ 从 remembered 中移除该词
→ 加入 forgotten
→ 加入 retryQuizWordIds
→ quizRetryCounts[wordId] + 1
→ quizSelfCorrectionCounts[wordId] + 1
→ 进入后续抽查队列
```

##### 点击“我不记得”

```text
点击“我不记得”
→ 加入 forgotten
→ 加入 retryQuizWordIds
→ quizRetryCounts[wordId] + 1
→ 展示中文释义
→ 当前轮结束后进入下一轮随机回流
```

#### 第二轮及以后抽查

第二轮及以后抽查对象：

```text
上一轮中 retryQuizWordIds 内的词
```

可选操作：

- `我记得`
- `我不记得`
- `下次再背`

##### 点击“下次再背”

```text
点击“下次再背”
→ 加入 forgotten
→ 加入 quizDeferredWordIds
→ TrainingWordState.needsRetest = true
→ retestReasons 增加 quiz-forgotten
→ 立即 mergeRetestItem 写入本地复习池
→ 展示中文释义
→ 该词退出本轮抽查
```

#### 抽查结束条件

```text
当前 quizWordIds 已全部处理
且 retryQuizWordIds 为空
→ session.stage = complete
```

即：所有抽查词最终必须变成：

- `我记得`，或
- 第二轮及以后选择 `下次再背`。

### 3.5 完成一组词流程

进入完成页时触发：

```text
session.stage === 'complete'
→ createInitialReviewItemsForTraining(...)
→ 所有非仓库有效词生成 / 合并本地复习状态
→ 写入 session_completed 匿名事件
→ 展示完成页
```

#### 完成页展示

完成页核心板块为“这几个词值得再看一眼”。

展示逻辑：

```text
抽查池词
→ 按内部抽查结果排序
→ 分为上下两个区域
```

上半区：

- 一轮抽查中点过 `我不记得` 的词。
- 点击过 `记错了` 的词。
- 第二轮及以后以 `下次再背` 结尾的词。
- 第二轮及以后最终 `我记得` 的词。

下半区：

- 一轮抽查直接点击 `我记得`，且没有点 `记错了` 的词。

前端不展示“一轮记得 / 二轮记得 / 下次再背”等内部标签。

#### 完成页操作

- `显示中文 / 隐藏中文`：控制完成页词表中文释义是否展示。
- 主观反馈：`很轻松 / 还可以 / 有点累`。
- `返回首页`。
- `下一组`：进入同一词书中的下一组，最后一组后循环回该词书第一组。

### 3.6 错词回流机制

当前系统有两层“错词回流”：

#### A. 本轮抽查内回流

触发来源：

- 抽查点击 `我不记得`。
- 抽查点击 `我记得` 后又点 `记错了`。

回流方式：

```text
加入 retryQuizWordIds
→ 当前抽查轮结束后随机生成下一轮
→ 直到该词被点“我记得”或“下次再背”
```

#### B. 跨次复习回流

触发来源：

- 完成训练后的所有有效词。
- 其中 `recovered`、`deferred` 风险更高，次日复习排序更靠前。
- 今日复习中点击 `我不记得`。
- 今日复习中点击 `下次再背`。

回流方式：

```text
写入 / 更新 RetestItem
→ 根据 dueAt 进入今日复习池
→ 根据 risk 和 overdueDays 排序
```

---

## 4. 单词状态机（Word State Machine）

### 4.1 设计原则

当前项目没有使用单一 `WordStatus` 枚举，而是采用多层状态叠加：

```text
训练内状态 TrainingWordState
+ 抽查过程状态 TrainingSession quiz fields
+ 跨次复习状态 RetestItem
+ 熟词仓库状态 WarehouseItem
```

这样做的原因是：一个词可能同时满足“复述阶段跳过过”“后来抽查记错了”“已进入 D1 复习”“风险较高”等多个条件，单一枚举难以表达。

### 4.2 状态层级

#### 层 1：训练内基础状态（TrainingWordState）

```ts
interface TrainingWordState {
  wordId: string;
  originalIndex: number;
  isKnownSkipped: boolean;
  isFocusReview: boolean;
  isRecallSkipped: boolean;
  wasRecallSkipped: boolean;
  needsRetest: boolean;
  retestReasons: Array<'quiz-forgotten'>;
}
```

| 字段 | 含义 | 生命周期 |
|---|---|---|
| `wordId` | 当前训练词 ID | 单次训练 |
| `originalIndex` | 原始词组顺序 | 单次训练 |
| `isKnownSkipped` | 新词阶段已作为熟词跳过 | 单次训练，并同步到雪球仓库 |
| `isFocusReview` | 重点复习标记 | 类型保留，当前主 UI 未使用 |
| `isRecallSkipped` | 当前是否被复述阶段跳过 | 单次训练 |
| `wasRecallSkipped` | 是否曾经在复述阶段跳过 | 单次训练 |
| `needsRetest` | 是否因抽查结果需要复习 | 单次训练，完成时转为 RetestItem |
| `retestReasons` | 进入复习原因 | 当前仅 `quiz-forgotten` |

#### 层 2：抽查状态（TrainingSession quiz fields）

| 字段 | 含义 |
|---|---|
| `quizWordIds` | 当前抽查轮词 ID |
| `quizCursor` | 当前抽查光标 |
| `quizRound` | 第几轮抽查 |
| `retryQuizWordIds` | 下一轮需要回流抽查的词 |
| `rememberedQuizWordIds` | 已点击过“我记得”的词 |
| `forgottenQuizWordIds` | 点击过“我不记得”或“记错了”的词 |
| `quizDeferredWordIds` | 点击过“下次再背”的词 |
| `quizRetryCounts` | 本轮内回流次数 |
| `quizSelfCorrectionCounts` | 点击“记错了”的次数 |

#### 层 3：跨次复习状态（RetestItem）

```ts
interface RetestItem {
  wordId: string;
  english: string;
  chinese: string;
  sourceGroupId: string;
  reasons: Array<'quiz-forgotten'>;
  stageIndex: number;
  dueAt: string;
  risk: 'normal' | 'first-pass' | 'recovered' | 'forgotten' | 'deferred';
  learnedAt: string;
  lastReviewedAt?: string;
  lastFirstAttemptResult?: 'remembered' | 'forgotten';
  lapseCount: number;
  initialLearningResult?: 'first-pass' | 'recovered' | 'deferred';
  retryCount: number;
  selfCorrectionCount: number;
}
```

#### 层 4：熟词仓库状态（WarehouseItem）

```ts
interface WarehouseItem {
  wordId: string;
  english: string;
  chinese: string;
  sourceGroupId: string;
}
```

仓库词在后续同浏览器训练中默认不再进入：

- 新词学习。
- 累加复述。
- 本轮抽查。
- 次日 D1 复习。

### 4.3 单词状态定义与流转规则

| 状态 | 触发条件 | 后续流转 | 是否进复习池 | 是否进错词池 |
|---|---|---|---|---|
| `NEW` 新词 | 出现在词组中，未在仓库 | 新词页展示 | 否 | 否 |
| `KNOWN_SKIPPED` 熟词跳过 | 新词页点击 `太熟了` | 写入雪球仓库，后续训练默认排除 | 否 | 否 |
| `LEARNING` 学习中 | 点击 `朗读 3 遍后继续` | 加入 `activeWordIds`，进入复述 | 训练完成后是 | 否 |
| `RECALLING` 复述中 | 进入复述轮 | 点击继续后完成当前词位 | 训练完成后是 | 否 |
| `RECALL_SKIPPED` 复述跳过 | 复述页点击 `跳过` 并确认 | 从后续复述过滤，仍进入抽查 | 训练完成后是 | 否，除非抽查出错 |
| `RECALL_RESTORED` 复述恢复 | 点击词序条中已跳过词 | 从当前适用轮次重新参与 | 训练完成后是 | 否 |
| `QUIZ_REMEMBERED_FIRST_PASS` 一轮记得 | 第一轮抽查点击 `我记得` 且未纠错 | 完成页下半区 | 是，`risk=first-pass` | 否 |
| `QUIZ_FORGOTTEN` 一轮不记得 | 抽查点击 `我不记得` | 加入下一轮抽查 | 是，若最终记得则 `risk=recovered` | 逻辑上属于本轮错词 |
| `QUIZ_SELF_CORRECTED` 记错了 | 点击 `我记得` 后点 `记错了` | 加入下一轮抽查 | 是，通常 `risk=recovered` | 逻辑上属于本轮错词 |
| `QUIZ_RECOVERED` 回流后记得 | 第二轮及以后点击 `我记得` | 完成页上半区 | 是，`risk=recovered` | 曾进入错词逻辑池 |
| `QUIZ_DEFERRED` 下次再背 | 第二轮及以后点击 `下次再背` | 退出本轮抽查 | 是，`risk=deferred` | 是 |
| `REVIEW_DUE` 今日复习 | `dueAt <= today` | 进入 `/retest` 队列 | 已在复习池 | 取决于 risk |
| `REVIEW_OVERDUE` 逾期 | `dueAt < today` | 今日复习排序中优先级提高 | 已在复习池 | 取决于 risk |
| `REVIEW_REMEMBERED` 复习记得 | 今日复习首次点击 `我记得` | 阶段升级，计算下一 dueAt | 保留复习状态，等待下次到期 | 否 |
| `REVIEW_FORGOTTEN` 复习不记得 | 今日复习首次点击 `我不记得` | 不升级，次日再到期，当天可继续回流 | 是，`risk=forgotten` | 是 |
| `REVIEW_DEFERRED` 复习下次再背 | 复习反馈页点击 `下次再背` | 次日再到期，风险最高 | 是，`risk=deferred` | 是 |
| `MASTERED_GREEN` 已掌握 / 绿灯 | 当前实现没有独立持久化 mastered 字段；复习点击记得后表现为 `risk=normal` 且阶段推进 | 到下一复习阶段继续验证；D60 后仍按 60 天循环 | 是，直到未来定义毕业规则 | 否 |

### 4.4 Word Lifecycle 状态图（文本版）

```text
NEW
 ├─ 新词页：太熟了
 │    → KNOWN_SKIPPED
 │    → WAREHOUSE
 │    → 后续训练默认排除
 │
 └─ 新词页：朗读 3 遍后继续
      → LEARNING
      → RECALLING
          ├─ 复述继续
          │    → QUIZ_READY
          │
          └─ 复述跳过
               → RECALL_SKIPPED
               → QUIZ_READY

QUIZ_READY
 └─ 第一轮随机英译中
      ├─ 我记得
      │    → SHOW_MEANING
      │    ├─ 确认无误
      │    │    → FIRST_PASS
      │    │    → REVIEW_QUEUE(D1, risk=first-pass)
      │    └─ 记错了
      │         → SELF_CORRECTED
      │         → QUIZ_RETRY_QUEUE
      │
      └─ 我不记得
           → FORGOTTEN
           → QUIZ_RETRY_QUEUE

QUIZ_RETRY_QUEUE
 └─ 第二轮及以后随机抽查
      ├─ 我记得
      │    → RECOVERED
      │    → REVIEW_QUEUE(D1, risk=recovered)
      │
      ├─ 我不记得
      │    → FORGOTTEN
      │    → QUIZ_RETRY_QUEUE
      │
      └─ 下次再背
           → DEFERRED
           → REVIEW_QUEUE(D1, risk=deferred)

REVIEW_QUEUE
 └─ dueAt <= today
      → TODAY_REVIEW
          ├─ 首次我记得
          │    → REVIEW_ADVANCED
          │    → next stage dueAt
          │
          └─ 首次我不记得
               → REVIEW_FORGOTTEN
               → 当天可回流
               ├─ 当天后来记得：不升级，退出今日队列
               └─ 下次再背：dueAt = 明天，risk=deferred
```

---

## 5. 复习系统（Spaced Repetition Logic）

### 5.1 当前复习系统定位

当前复习系统不是完整 SuperMemo / Anki 算法，而是固定阶段调度：

```ts
REVIEW_STAGE_DAYS = [1, 3, 7, 14, 30, 60]
```

即：

```text
D1 → D3 → D7 → D14 → D30 → D60
```

系统保存的是：

- 当前阶段索引 `stageIndex`。
- 下一次到期日期 `dueAt`。
- 风险排序 `risk`。
- 遗忘次数、回流次数、自我纠错次数等辅助字段。

### 5.2 今日复习池如何生成

今日复习池由 `buildTodayReviewQueue(items, today)` 生成。

规则：

```text
输入：localStorage 中所有 RetestItem
→ 过滤 dueAt <= today 的词
→ dueAt < today 视为逾期
→ 根据 risk 排序
→ 根据逾期天数排序
→ 相同条件随机打散
→ 输出今日复习队列
```

#### 风险排序

```ts
const RISK_RANK = {
  deferred: 0,
  forgotten: 1,
  recovered: 1,
  first-pass: 2,
  normal: 2,
};
```

排序优先级：

```text
deferred
→ forgotten / recovered
→ first-pass / normal
→ 逾期更久的更靠前
→ 同级随机
```

### 5.3 训练完成后如何进入复习池

完成训练时，系统调用 `createInitialReviewItemsForTraining`。

输入：

- 本组全部词。
- 单词训练状态。
- 抽查忘记词。
- 抽查下次再背词。
- 回流次数。
- 记错次数。

规则：

```text
过滤掉 isKnownSkipped = true 的仓库词
→ 剩余有效词全部生成 RetestItem
→ stageIndex = 0
→ dueAt = learnedAt + 1 day
→ learnedAt = 今天
→ risk 根据本轮抽查表现确定
```

#### 初始风险

| 条件 | initialLearningResult | risk |
---|---|---|
| 没有抽查问题，一轮直接记得 | `first-pass` | `first-pass` |
| 抽查中忘记过，但最终本轮记得 | `recovered` | `recovered` |
| 第二轮及以后点击下次再背 | `deferred` | `deferred` |

### 5.4 next review 如何计算

当前阶段数组：

```text
index 0 = D1
index 1 = D3
index 2 = D7
index 3 = D14
index 4 = D30
index 5 = D60
```

当用户在今日复习中首次点击 `我记得`：

```text
nextStageIndex = min(stageIndex + 1, 最后一个阶段)
interval = REVIEW_STAGE_DAYS[nextStageIndex] - REVIEW_STAGE_DAYS[stageIndex]
dueAt = reviewedAt + interval
risk = normal
lastFirstAttemptResult = remembered
```

示例：

```text
D1 当天记得
→ stageIndex: 0 → 1
→ interval: 3 - 1 = 2 天
→ dueAt = 今天 + 2 天
```

D60 之后：

```text
stageIndex 保持 D60
dueAt = reviewedAt + 60 天
```

### 5.5 哪些行为会影响复习权重

| 用户行为 | 字段影响 | 排序影响 |
|---|---|---|
| 首次学习一轮记得 | `risk=first-pass` | 次日排序较低 |
| 本轮抽查忘记后又记得 | `risk=recovered`，`retryCount > 0` | 次日排序高于 first-pass |
| 本轮点击记错了 | `selfCorrectionCount + 1`，通常进入 recovered | 可用于后续细分高风险词 |
| 本轮下次再背 | `risk=deferred` | 次日最高优先级 |
| 今日复习我不记得 | `risk=forgotten`，`lapseCount + 1` | 次日高优先级 |
| 今日复习下次再背 | `risk=deferred` | 次日最高优先级 |
| 复习逾期 | `overdueDays` 派生计算 | 同风险下逾期越久越靠前 |

### 5.6 错词如何影响复习频率

当前实现中，错词不会改变固定阶段数组本身，但会影响：

- 是否升级阶段。
- 下次到期日。
- 今日复习排序。
- 风险标记。

规则：

```text
今日复习首次我记得
→ 升级到下一阶段

今日复习首次我不记得
→ 不升级
→ dueAt = 明天
→ risk = forgotten
→ lapseCount + 1

今日复习点击下次再背
→ 不升级
→ dueAt = 明天
→ risk = deferred
```

注意：

- 如果某词今日第一次复习点了 `我不记得`，即使当天回流后又点 `我记得`，也不会升级阶段。
- 当天后续点 `我记得` 只会让它退出今日队列，不改变已经写入的“次日再到期”长期状态。

---

## 6. 数据结构设计（Data Model）

### 6.1 前端当前直接使用的数据结构

#### VocabularyWord

```ts
interface VocabularyWord {
  id: string;
  english: string;
  chinese: string;
  wordId?: string;
  entryId?: string;
  bookId?: string;
  card?: VocabularyWordCard;
}
```

| 字段 | 含义 | 当前来源 | 前端/后端 |
|---|---|---|---|
| `id` | 训练中使用的唯一 ID | `wordGroups.ts` 生成 | 前端必需，后端应持久化 |
| `english` | 英文显示词 | 内置词组 | 前端展示 |
| `chinese` | 当前训练释义 | 内置词组 | 前端展示 |
| `wordId` | 未来主词条 ID | `lexicon.ts` adapter 预留 | 后端推荐 |
| `entryId` | 未来学习条目 ID | `lexicon.ts` adapter 预留 | 后端推荐 |
| `bookId` | 未来词书 ID | `lexicon.ts` adapter 预留 | 后端推荐 |
| `card` | 词卡扩展内容 | 预留 | 前端展示 / 后端提供 |

#### WordGroup

```ts
interface WordGroup {
  id: string;
  unit: string;
  title: string;
  description: string;
  words: VocabularyWord[];
}
```

用途：

- 当前训练的最小词组单位。
- `/topics` 页面展示。
- `/train` 页面通过 `groupId` 查找。

#### VocabularyCatalog

```ts
interface VocabularyCatalog {
  level: 'junior' | 'ielts';
  title: string;
  description: string;
  groups: WordGroup[];
}
```

用途：

- 首页词书选择。
- 主题选择页词组过滤。
- 下一组跳转时确定同一词书内顺序。

### 6.2 未来词库正规化模型

`src/data/lexicon.ts` 已定义更接近正式词库的数据结构，但当前 UI 尚未完全接入。

#### LexiconWord

```ts
interface LexiconWord {
  wordId: string;
  displayForm: string;
  normalizedForm: string;
  entryType: string;
  partOfSpeech?: string[];
}
```

定位：

- 表示英文词本身。
- 同一个英文词可以有多个学习条目。

#### LearningEntry

```ts
interface LearningEntry {
  entryId: string;
  wordId: string;
  meaningZh?: string;
  meaningZhShort?: string;
  meaningZhFull?: string;
  definitionEn?: string;
  partOfSpeech?: string[];
  phonetic?: string | null;
  phoneticUS?: string | null;
  card?: VocabularyWordCard;
}
```

定位：

- 表示某个词的一条学习意义。
- 例句、搭配、词根词缀、音标等应挂在学习条目上。

#### WordBook

```ts
interface WordBook {
  bookId: string;
  name: string;
  description?: string;
  version?: string;
  enabled?: boolean;
}
```

定位：

- 表示一本词书，如初中词汇、雅思词汇。

#### WordBookMembership

```ts
interface WordBookMembership {
  bookId: string;
  entryId: string;
  wordId: string;
  sourceOrder: number;
  unit?: string | null;
  themeId?: string | null;
  themeTitle?: string | null;
  displayMeaningOverride?: string;
  verified?: boolean;
}
```

定位：

- 表示某个学习条目属于某本词书、某个单元或主题。
- 支持同一个词在不同词书中使用不同展示释义。

### 6.3 TrainingSession（一次学习流）

`TrainingSession` 是当前训练页的核心状态容器。

| 字段 | 含义 |
|---|---|
| `strategy` | 当前复述策略 |
| `words` | 当前词组全部词 |
| `wordStates` | 每个词的训练内状态 |
| `stage` | 当前训练阶段 |
| `introCursor` | 新词介绍光标 |
| `activeWordIds` | 已进入训练的有效词 |
| `currentRoundTemplate` | 当前复述轮原始计划 |
| `currentRound` | 当前复述轮过滤后的实际词 |
| `recallCursor` | 当前复述轮光标 |
| `currentRecallWordId` | 当前复述词 |
| `pendingRounds` | 等待执行的补充复述轮 |
| `supplementsQueued` | 补充轮是否已入队 |
| `completedRounds` | 已完成复述词位 |
| `quizWordIds` | 当前抽查轮词 |
| `quizCursor` | 当前抽查光标 |
| `quizRound` | 当前抽查轮次 |
| `retryQuizWordIds` | 下一轮需要抽查的词 |
| `rememberedQuizWordIds` | 已自评记得的词 |
| `forgottenQuizWordIds` | 曾自评不记得或记错的词 |
| `quizDeferredWordIds` | 下次再背词 |
| `quizRetryCounts` | 抽查回流次数 |
| `quizSelfCorrectionCounts` | 记错了次数 |
| `hintedWordIds` | 复述阶段点过提示的词 |
| `openHintWordId` | 当前打开中文提示的词 |
| `spacedMissedRecallCounts` | spaced-queue 中错过复述次数 |
| `recoveryRounds` | spaced-queue 恢复后补排轮次 |

### 6.4 ReviewQueue / RetestItem

当前没有单独 `ReviewQueue` 持久化表。今日复习队列是由 `RetestItem[]` 派生出来的临时队列。

```text
localStorage RetestItem[]
→ buildTodayReviewQueue(...)
→ 当前页面 state items
```

#### localStorage key

```text
snowball-words:retest-items
```

#### 更新方式

| 场景 | 更新函数 | 结果 |
|---|---|---|
| 训练完成 | `createInitialReviewItemsForTraining` + `mergeRetestItem` | 所有有效词进入 D1 |
| 抽查下次再背 | `mergeStateRetest` + `mergeRetestItem` | 该词立即进入复习池 |
| 今日复习记得 | `answerReviewRemembered` + `mergeRetestItem` | 阶段升级 |
| 今日复习不记得 | `answerReviewForgotten` + `mergeRetestItem` | 不升级，次日再到期 |
| 今日复习下次再背 | `deferReviewItem` + `mergeRetestItem` | 次日再到期，风险最高 |

### 6.5 WordBook / 熟词仓库

当前“熟词库”实现为雪球仓库。

#### localStorage key

```text
snowball-words:warehouse-items
```

#### 规则

```text
新词页点击“太熟了”
→ addWarehouseItem
→ 后续 createTrainingSession 时读 loadWarehouseItems
→ 对应词预标记 isKnownSkipped
→ 自动跳过训练、复述、抽查、D1 复习
```

### 6.6 匿名事件数据模型

```ts
interface TrainingEvent {
  type: string;
  sessionId: string;
  deviceId: string;
  strategy?: Strategy;
  groupId?: string;
  stage?: string;
  buttonId?: string;
  wordId?: string;
  originalIndex?: number;
  dueAt?: string;
  value?: string | number | boolean;
  metrics?: Record<string, number>;
  createdAt?: string;
}
```

#### 当前写入位置

- 如果配置 `VITE_CLOUDBASE_ENV_ID`，写入 CloudBase 集合 `training_events`。
- 如果未配置 CloudBase 环境，写入函数直接返回，不影响训练。
- 所有写入失败都会被静默忽略。

#### 设备与会话

| ID | 生成方式 | 持久性 |
|---|---|---|
| `deviceId` | `crypto.randomUUID()`，存入 localStorage | 同一浏览器持久 |
| `sessionId` | 每次进入训练或复习生成 | 单次会话 |

---

## 7. 核心规则总结（Business Rules）

### 7.1 熟词仓库规则

1. 新词页点击 `太熟了` 才进入雪球仓库。
2. 仓库词在同浏览器后续训练中默认跳过。
3. 仓库词不进入新词学习、复述、抽查、次日 D1。
4. 用户可在 `/warehouse` 移出仓库。
5. 移出后，下次选择对应词组时会重新出现。

### 7.2 新词学习规则

1. 每个非仓库词必须经过新词页。
2. 点击 `朗读 3 遍后继续` 后，词才加入 `activeWordIds`。
3. 新词阶段自动播放读音依赖浏览器 `speechSynthesis`。
4. 当前没有正式音频资源和音标数据。

### 7.3 复述规则

1. 复述页默认只显示英文。
2. 中文释义必须用户主动点击提示才展示。
3. 提示开关可反复打开/关闭。
4. 复述点击继续才计入实际复述词位。
5. 复述跳过会移出后续复述，但保留抽查资格。
6. 复述跳过不会自动进入雪球仓库。
7. 复述跳过不会自动进入复习池。

### 7.4 抽查规则

1. 抽查方向为英译中自评。
2. 抽查池包含所有非仓库词。
3. 第一轮不提供 `下次再背`。
4. 第一轮点击 `我不记得` 后，词进入第二轮随机回流。
5. 点击 `我记得` 后必须先展示中文，并允许点 `记错了`。
6. `记错了` 会把该词重新放入后续抽查队列。
7. 第二轮及以后才提供 `下次再背`。
8. 抽查结束条件是没有待回流词。

### 7.5 完成页规则

1. 完成页不展示内部抽查状态标签。
2. 上半区展示抽查中有问题的词。
3. 下半区展示第一轮直接记得的词。
4. 中文默认隐藏，由开关控制。
5. 完成页主观反馈只记录用户感受，不影响复习调度。

### 7.6 复习池规则

1. 训练完成后，所有非仓库有效词都进入次日 D1。
2. `first-pass / recovered / deferred` 只影响次日排序，不影响是否进入 D1。
3. 今日复习池只展示 `dueAt <= today` 的词。
4. `dueAt < today` 为逾期。
5. 今日复习首次点击 `我记得` 才升级阶段。
6. 今日复习首次点击 `我不记得` 不升级，次日再到期。
7. 今日复习中“后面又想起来”不覆盖首次失败结果。
8. 今日复习点击 `下次再背` 后，次日以最高风险优先出现。

### 7.7 数据记录规则

1. 训练事件为匿名事件。
2. 事件写入失败不阻断训练。
3. 按钮点击记录使用内部 `buttonId`，不依赖用户可见文案。
4. 完成事件汇总复述覆盖率、计划完成率、按钮点击等指标。

---

## 8. 当前系统未确定 / 开放问题（Open Questions）

### 8.1 已写死逻辑

| 逻辑 | 当前写死位置 | 说明 |
|---|---|---|
| 训练模式选项只暴露无痛 / 微痛 | `App.tsx` | `baseline`、`spaced-queue` 仍可通过 URL 内部访问 |
| 无痛模式窗口大小为 3 | `strategies.ts` | `sliding-window` 当前固定取最近 3 个词 |
| 复习阶段为 D1/D3/D7/D14/D30/D60 | `reviewSchedule.ts` | 暂无后台可配置 |
| 复习风险排序 | `reviewPool.ts` | `deferred` 最高，`forgotten/recovered` 次之 |
| localStorage key | 多个 core 文件 | 当前无账号，不跨设备 |
| 词组内容 | `wordGroups.ts` | 当前内置词表，未接远程词库 |

### 8.2 尚未实现

| 能力 | 当前状态 |
|---|---|
| 无限雪球完整训练流 | 只有入口说明 |
| Profile 学习记录 | 占位 |
| WordQuest AI 语境训练 | 占位 |
| 正式账号体系 | 未实现 |
| 后端用户词库 | 未实现 |
| 正式教师端 / 管理端 | 不在当前规划 |
| 图片导入词表 | 未实现 |
| 语音识别朗读判断 | 未实现 |
| 发音评分 | 未实现 |
| 拼写检查 | 未实现 |
| 中译英抽查 | 未实现 |
| 词卡弹窗完整内容 | 数据结构预留，UI 未完整实现 |
| 正式音标和真人音频 | 未实现 |

### 8.3 可能冲突点

#### 冲突点 1：`focus-extra` 状态存在但 UI 主流程不可达

代码中保留：

- `markCurrentWordFocus`
- `completeFocusReading`
- `isFocusReview`
- `focus-extra`

但当前新词页没有 `不熟，重点复习` 入口。

建议：

- 如果 V1 不恢复重点复习，应移除或标注为预留。
- 如果 V2 需要重点复习，应重新定义它与 D1 复习、风险排序的关系。

#### 冲突点 2：`RetestReason` 只有 `quiz-forgotten`

当前训练完成后，所有有效词都会进入 D1，但 `reasons` 仍使用 `quiz-forgotten`。

这会造成语义偏差：

```text
first-pass 的词也可能带 reasons: ['quiz-forgotten']
```

建议：

- 后续扩展为：
  - `initial-learned`
  - `quiz-forgotten`
  - `quiz-deferred`
  - `review-forgotten`
  - `review-deferred`

#### 冲突点 3：完成事件中的 quizAccuracy 口径可能不稳定

当前 `session_completed` 中：

```ts
quizAccuracy = rememberedQuizWordIds.length / session.quizWordIds.length
```

但 `session.quizWordIds` 在多轮抽查后可能已经是最后一轮回流词，而不是第一轮完整抽查池。

建议：

- 增加稳定字段：
  - `initialQuizWordCount`
  - `firstRoundRememberedCount`
  - `finalRememberedCount`
  - `deferredCount`
  - `retryWordCount`

#### 冲突点 4：错词池目前是逻辑池，不是独立数据表

用户语言中可能会说“错词池 / 错词本”，但当前实现只有：

- 训练内 `forgottenQuizWordIds`
- 训练内 `retryQuizWordIds`
- 跨次 `RetestItem.risk`
- `lapseCount`

没有独立 `WrongWordBook`。

建议：

- V1 文档中统一称为“错词逻辑池”。
- V2 若需要单独错词本，再定义与复习池的关系。

#### 冲突点 5：`lexicon.ts` 已有正式词库结构，但 UI 仍使用 `wordGroups.ts`

这说明词库架构已有方向，但还没有完成迁移。

建议：

- 短期继续使用 `wordGroups.ts` 保障 demo 稳定。
- 后续接正式词库时，让 `lexicon.ts` 成为词库入口，`wordGroups.ts` 退化为 mock / seed 数据。

#### 冲突点 6：复述跳过的实验含义需要继续观察

当前复述跳过：

- 不进入仓库。
- 不自动进入复习池。
- 仍进入抽查。

这符合“临时不滚，但要检查”的语义。

但它会降低实际复述词位数，因此分析时必须同时看：

- 抽查正确率。
- 复述覆盖率。
- 实际复述词位数。
- 计划完成率。

#### 冲突点 7：CloudBase 只写事件，不保存学习主状态

当前学习主状态保存在浏览器本地：

- 复习池：localStorage。
- 仓库：localStorage。
- 设备 ID：localStorage。

CloudBase 当前只负责事件流。

影响：

- 换浏览器 / 换设备后复习池和仓库不会同步。
- 无法做真实账号级长期追踪。
- 当前适合 demo 和本机测试，不适合正式多端产品。

---

## 9. 开发实现建议

### 9.1 前端开发

优先保持以下边界：

- `TrainingSession` 只负责一次训练内状态，不直接写 localStorage。
- localStorage 写入放在页面层或专门 storage 模块。
- 训练策略只负责生成轮次，不关心 UI。
- 今日复习队列由 `RetestItem[]` 派生，不单独持久化。

### 9.2 后端开发

如果后续接入真实后端，建议最小表结构为：

```text
users
devices
word_books
lexicon_words
learning_entries
word_book_memberships
user_word_progress
training_sessions
training_events
warehouse_items
```

其中当前 `RetestItem` 应升级为 `user_word_progress`，字段至少包含：

- `userId`
- `wordId`
- `entryId`
- `bookId`
- `sourceGroupId`
- `stageIndex`
- `dueAt`
- `risk`
- `learnedAt`
- `lastReviewedAt`
- `lastFirstAttemptResult`
- `lapseCount`
- `retryCount`
- `selfCorrectionCount`
- `isInWarehouse`

### 9.3 设计师

设计时应围绕三类页面心智：

1. **开始前**：首页、主题选择、设置。
2. **训练中**：新词、复述、抽查。
3. **训练后**：完成页、今日复习、雪球仓库。

低压力原则：

- 不直接暴露内部算法标签。
- 错了之后先展示中文，再继续。
- 给用户低压力出口：太熟了、提示、下次再背。
- 重要状态变化要解释，但不要频繁打断。

---

## 10. 当前代码级数据流总图

```text
wordGroups.ts
  → vocabularyCatalogs
  → 首页词书选择 / topics 词组选择
  → /train 创建 TrainingSession

localStorage warehouse-items
  → createTrainingSession knownSkippedWordIds
  → isKnownSkipped
  → 排除新词 / 复述 / 抽查 / D1

TrainingSession
  → introduce
  → recall
  → quiz
  → complete

complete
  → createInitialReviewItemsForTraining
  → mergeRetestItem
  → localStorage retest-items

localStorage retest-items
  → buildTodayReviewQueue
  → 首页今日复习卡片
  → /retest
  → answerReviewRemembered / answerReviewForgotten / deferReviewItem
  → mergeRetestItem

用户行为
  → analytics.track
  → CloudBase training_events（可选）
```

