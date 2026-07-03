# Snowball Words V1 今日复习池与固定阶段调度设计

## 背景

V1 需要实现“今日复习池与固定阶段调度”。当前重点不是引入 FSRS、Anki 算法或复杂记忆公式，而是把已确认的固定复习节点稳定落地：首次训练后的有效词进入次日 D1，后续按 D1、D3、D7、D14、D30、D60 推进。

本设计同时回应一个实现问题：不要在业务逻辑里反复手写 `D1 / D3 / D7 / D14 / D30 / D60` 和对应间隔。阶段标签可以保留给展示和文档，但计算应由统一的调度模块完成。

## 推荐方案

使用固定阶段天数数组表达产品节点：

```ts
const REVIEW_STAGE_DAYS = [1, 3, 7, 14, 30, 60] as const;
```

业务状态中优先保存阶段索引：

```ts
stageIndex: 0 // D1
dueAt: '2026-06-18'
```

展示时再把索引转换为标签：

```ts
getStageLabel(0) // D1
```

阶段推进和间隔计算统一由 `src/core/reviewSchedule.ts` 负责：

- `getStageLabel(stageIndex)`
- `getNextStageIndex(stageIndex)`
- `getNextIntervalDays(stageIndex)`
- `calculateNextDueDate(completedOn, stageIndex)`
- `getTodayLocalDate()`
- `compareLocalDate(a, b)`
- `getOverdueDays(dueAt, today)`
- `isReviewDue(dueAt, today)`

## 为什么不用纯公式

`1, 3, 7, 14, 30, 60` 不是严格指数序列，也不是简单等差序列。它本质上是产品人为确认的一组固定复习节点。

所以不建议用 `2^n` 或其他数学公式强行拟合。更合适的方式是：

- 用数组表达固定产品节点；
- 用函数从数组计算下一阶段和增量间隔；
- 让 UI 标签从同一数据源生成。

这样既避免手写重复配置，也不会把产品节点变成难懂的魔法公式。

## 阶段推进规则

从当前阶段进入下一阶段时：

```ts
nextStageIndex = Math.min(stageIndex + 1, REVIEW_STAGE_DAYS.length - 1);
```

间隔由相邻节点差值计算：

```ts
D1 -> D3: 3 - 1 = 2
D3 -> D7: 7 - 3 = 4
D7 -> D14: 14 - 7 = 7
D14 -> D30: 30 - 14 = 16
D30 -> D60: 60 - 30 = 30
```

D60 通过后不新增 D90 或其他阶段，继续保持 D60，并以 60 天后作为下一次 `dueAt`。

## 今日复习池筛选

今日复习池只按业务状态筛选，不从事件日志倒推：

```ts
dueAt <= today
```

其中：

- `dueAt < today`：逾期词。
- `dueAt === today`：今日正常到期词。
- `dueAt > today`：未到期，不进入今日复习池。

日期判断使用用户本地自然日字符串，例如 `YYYY-MM-DD`，避免直接用毫秒差造成时区边界错误。

## 排序规则

今日复习池先按风险，再按逾期天数排序：

```ts
riskRank ASC
overdueDays DESC
randomTieBreaker
```

V1 风险优先级：

1. `deferred`
2. `forgotten` / `recovered`
3. `normal` / `first-pass`

同风险、同逾期天数内允许随机打乱，但测试中应允许注入随机函数，保证结果可验证。

## 首次学习后的 D1 进入规则

所有完成当日训练、且没有在新词阶段作为熟词放入雪球仓库的词，都进入次日 D1。

首次学习结果只影响 D1 的排序优先级，不影响是否进入 D1：

- `first-pass`：第一轮抽查首次选择 `我记得`，且没有点 `记错了`。
- `recovered`：第一轮不记得、点过 `记错了`，或进入回流后最终选择 `我记得`。
- `deferred`：最终选择 `下次再背`。

三者都设置：

```ts
stageIndex = 0
dueAt = tomorrow
```

其中 `deferred` 优先级最高，`recovered` 次之，`first-pass` 最低。

## 跨日复习节点处理

跨日复习阶段只看该词在本次复习节点的首次无提示回答：

- 首次选择 `我记得`：当前节点通过，进入下一固定阶段，并从实际完成日期计算新的 `dueAt`。
- 首次选择 `我不记得`：当前节点不升级，`lapseCount + 1`，`dueAt = tomorrow`，风险提高；即使当天回流后最终想起，也不视为通过该节点。
- 选择 `下次再背`：退出今日队列，`dueAt = tomorrow`，风险设为最高。

逾期词完成后也从实际完成日期重新计算下一次 `dueAt`，不从旧到期日继续追赶。

## 数据模型

优先在现有本地复习存储上演进，不维护 D1/D3/D7 多个池。每个词只维护一份当前复习状态。

建议新增或等价维护：

```ts
interface WordReviewState {
  wordId: string;
  bookId?: string;
  sourceGroupId: string;
  english: string;
  chinese: string;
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

如果现有 `RetestItem` 已承担部分复习池功能，实现时应做兼容迁移或安全默认值，不另建重复来源。

## 不做内容

V1 不实现：

- FSRS 或 Anki 完整算法。
- D4、D5 等额外阶段。
- 多条重复复习任务。
- 自动高频错词 Snowball。
- 账号系统和完整数据看板。
- 永久掌握判定。

## 测试重点

测试应覆盖：

- 阶段标签、阶段推进和间隔计算。
- D60 之后保持 D60 且 60 天后再到期。
- `dueAt <= today` 的今日池筛选。
- 逾期天数计算和排序。
- 首次学习三种结果进入次日 D1。
- 新词阶段进入雪球仓库的词不进入 D1。
- 跨日首次记得时升级阶段。
- 跨日首次不记得时不升级，次日再到期。
- 选择下次再背后退出今日队列，次日最高优先级。
- 日期按本地自然日处理。

