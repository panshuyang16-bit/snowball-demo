# Review Schedule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement V1 today review pool with fixed-stage scheduling, using one review state per word and a shared schedule module.

**Architecture:** Add `reviewSchedule.ts` for date/stage calculations and `reviewPool.ts` for storage normalization, initial-learning scheduling, due queue sorting, and review answer transitions. Reuse the existing `snowball-words:retest-items` localStorage key so old pending review items can be normalized safely.

**Tech Stack:** React, TypeScript, Vite, Vitest, localStorage.

---

### Task 1: Fixed Review Schedule Core

**Files:**
- Create: `src/core/reviewSchedule.ts`
- Test: `src/core/reviewSchedule.test.ts`

- [ ] Write tests for fixed stage labels, interval calculation, D60 behavior, local date comparison, due filtering, and overdue days.
- [ ] Run `npm test -- --run src/core/reviewSchedule.test.ts` and verify tests fail because the module does not exist.
- [ ] Implement `REVIEW_STAGE_DAYS`, `getStageLabel`, `getNextStageIndex`, `getNextIntervalDays`, `addDaysLocal`, `getTomorrowLocalDate`, `compareLocalDate`, `isReviewDue`, and `getOverdueDays`.
- [ ] Run `npm test -- --run src/core/reviewSchedule.test.ts` and verify the new schedule tests pass.

### Task 2: Review Pool State and Storage

**Files:**
- Modify: `src/core/types.ts`
- Modify: `src/core/retest.ts`
- Create: `src/core/reviewPool.ts`
- Test: `src/core/reviewPool.test.ts`

- [ ] Write tests for legacy item normalization, first-pass/recovered/deferred initial scheduling, warehouse-excluded words, today queue filtering/sorting, remembered stage advancement, forgotten non-advancement, and deferred handling.
- [ ] Run `npm test -- --run src/core/reviewPool.test.ts` and verify tests fail because the module/types do not exist.
- [ ] Extend `RetestItem` into a full review state with `stageIndex`, `dueAt`, `risk`, `learnedAt`, `lastReviewedAt`, `lastFirstAttemptResult`, `lapseCount`, `initialLearningResult`, `retryCount`, and `selfCorrectionCount`.
- [ ] Update `retest.ts` to normalize legacy localStorage data and merge items without duplicate word records.
- [ ] Implement `reviewPool.ts` helpers for creating initial D1 items, building today’s queue, answering remembered/forgotten, and deferring.
- [ ] Run `npm test -- --run src/core/reviewPool.test.ts src/core/retest.test.ts` and verify tests pass.

### Task 3: Connect Training Completion to D1 Scheduling

**Files:**
- Modify: `src/core/session.ts`
- Modify: `src/core/session.test.ts`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

- [ ] Write tests for quiz deferred/self-correction tracking and for training completion creating D1 entries for all non-warehouse words.
- [ ] Run targeted tests and verify they fail before implementation.
- [ ] Add quiz tracking fields for deferred words, retry counts, and self-correction counts.
- [ ] Replace completion-time “only wrong words enter retest” behavior with “all effective trained words enter next-day D1,” classified as `first-pass`, `recovered`, or `deferred`.
- [ ] Keep new-word warehouse words excluded from D1.
- [ ] Run targeted tests and verify they pass.

### Task 4: Update Today Review Interaction

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

- [ ] Write tests for today queue count using due-only items, first remembered advancing stage, first forgotten requeueing without stage advancement, and next-time deferral.
- [ ] Run targeted tests and verify they fail before implementation.
- [ ] Update Home/Settings retest counts to use due review queue.
- [ ] Update `RetestPage` to use today queue, show forgotten feedback, requeue forgotten items behind the queue, and allow `下次再背` after a forgotten answer.
- [ ] Track minimal review events without blocking the flow.
- [ ] Run targeted tests and verify they pass.

### Task 5: Documentation and Full Verification

**Files:**
- Modify: `docs/decision-log.md`
- Modify: `docs/changelog.md`

- [ ] Add decision-log entries for one-state review pool, fixed stage array scheduling, initial D1 scheduling, and cross-day first-attempt rules.
- [ ] Add changelog entries only for implemented user-visible review changes.
- [ ] Run `npm test -- --run`.
- [ ] Run `npm run build`.
- [ ] Report changed files, final review state shape, queue filtering/sorting, migration behavior, and verification output.

