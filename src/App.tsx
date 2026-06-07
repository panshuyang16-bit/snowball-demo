import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { analytics } from './core/appAnalytics';
import { createSessionId, getDeviceId } from './core/identity';
import {
  loadRetestItems,
  mergeRetestItem,
  removeRetestItem,
} from './core/retest';
import {
  answerCurrentQuiz,
  completeRecallWord,
  createTrainingSession,
  jumpToRecallWord,
  restoreSessionRecallWord,
  skipCurrentWordAsKnown,
  skipSessionRecallWord,
  submitCurrentWord,
  toggleRecallHint,
  type TrainingSession,
} from './core/session';
import { calculateMetrics } from './core/training';
import type { RetestItem, Strategy, TrainingWordState, VocabularyWord } from './core/types';
import {
  findCatalog,
  findWordGroup,
  vocabularyCatalogs,
  wordGroups,
  type WordGroup,
} from './data/wordGroups';

const ONBOARDING_KEY = 'snowball-words:onboarding-seen';
const INTRO_SKIP_CONFIRM_KEY = 'snowball-words:intro-skip-confirmed';
const STRATEGIES: Strategy[] = [
  'baseline',
  'reverse-balance',
  'sliding-window',
  'spaced-queue',
];
const STRATEGY_OPTIONS: Array<{
  value: Strategy;
  label: string;
  description: string;
}> = [
  {
    value: 'baseline',
    label: '基础版',
    description: '按顺序逐步复述，适合做原始对照。',
  },
  {
    value: 'reverse-balance',
    label: '反向平衡版',
    description: '正向练完再反向带回，观察顺序影响。',
  },
  {
    value: 'sliding-window',
    label: '滑动窗口版',
    description: '每轮只带最近几个词，降低一次性压力。',
  },
  {
    value: 'spaced-queue',
    label: '间隔队列版',
    description: '按间隔重复出现，模拟分散复习节奏。',
  },
];

function isStrategy(value: string | null): value is Strategy {
  return STRATEGIES.includes(value as Strategy);
}

function SnowballProgress({ value }: { value: number }) {
  const percentage = Math.max(6, Math.min(100, value));
  const size = 34 + percentage * 0.28;
  return (
    <div className="progress-wrap" aria-label={`训练进度 ${Math.round(percentage)}%`}>
      <div className="progress-track">
        <span style={{ width: `${percentage}%` }} />
      </div>
      <div className="snowball" style={{ width: size, height: size }}>
        <span>❄</span>
      </div>
    </div>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <main className="app-shell">
      <header className="brand">
        <Link to="/" className="brand-link">
          <span className="brand-mark">❄</span>
          <span>
            <strong>Snowball Words</strong>
            <small>无痛背单词</small>
          </span>
        </Link>
        <button className="back-button" onClick={() => navigate(-1)}>
          返回上一级
        </button>
      </header>
      {children}
    </main>
  );
}

function Onboarding({ onComplete }: { onComplete: () => void }) {
  return (
    <PageShell>
      <section className="hero">
        <span className="eyebrow">像滚雪球一样，自然记住</span>
        <h1>每次只多带一个词。</h1>
        <p>不用盯着长长的词表硬背，跟着节奏轻轻复述就好。</p>
      </section>
      <section className="steps">
        <article className="step-card">
          <b>01</b>
          <div>
            <h2>先认识一个新词</h2>
            <p>看英文和中文，慢慢朗读 3 遍。</p>
          </div>
        </article>
        <article className="step-card">
          <b>02</b>
          <div>
            <h2>把前面的词带一遍</h2>
            <p>只看英文回忆中文，雪球会一点点变大。</p>
          </div>
        </article>
        <article className="step-card">
          <b>03</b>
          <div>
            <h2>卡住时点一下提示</h2>
            <p>不追求一次全对，先轻松完成一轮。</p>
          </div>
        </article>
      </section>
      <button className="primary-button" onClick={onComplete}>
        开始体验
      </button>
    </PageShell>
  );
}

function HomePage() {
  const [searchParams] = useSearchParams();
  const requestedStrategy = searchParams.get('strategy');
  const strategy = isStrategy(requestedStrategy) ? requestedStrategy : 'baseline';
  const catalog = findCatalog(searchParams.get('level'));
  const [showOnboarding, setShowOnboarding] = useState(
    () => localStorage.getItem(ONBOARDING_KEY) !== 'true',
  );
  const retestCount = loadRetestItems().length;
  const strategyHref = (value: Strategy) =>
    catalog ? `/?level=${catalog.level}&strategy=${value}` : `/?strategy=${value}`;

  if (showOnboarding) {
    return (
      <Onboarding
        onComplete={() => {
          localStorage.setItem(ONBOARDING_KEY, 'true');
          setShowOnboarding(false);
        }}
      />
    );
  }

  return (
    <PageShell>
      <section className="hero compact">
        <span className="eyebrow">今日雪球</span>
        <h1>{catalog ? `选择${catalog.title}词组` : '选择词汇入口'}</h1>
        <p>
          {catalog
            ? '每组跟着节奏轻轻复述。放轻松，一步一步来。'
            : '先选初中词汇或雅思词汇，再进入对应词组。'}
        </p>
      </section>

      {retestCount > 0 && (
        <Link to="/retest" className="retest-banner">
          <span className="retest-icon">↻</span>
          <span>
            <strong>你有 {retestCount} 个词待复测</strong>
            <small>先看看上次卡住的词还记得吗？</small>
          </span>
          <b>去复测</b>
        </Link>
      )}

      <section className="strategy-switcher" aria-label="版本切换">
        <div className="section-heading">
          <span className="eyebrow">版本切换</span>
          <h2>选择今天要预览的训练版本</h2>
        </div>
        <div className="strategy-grid">
          {STRATEGY_OPTIONS.map((item) => (
            <Link
              key={item.value}
              to={strategyHref(item.value)}
              className={`strategy-option${strategy === item.value ? ' active' : ''}`}
              aria-current={strategy === item.value ? 'page' : undefined}
            >
              <strong>{item.label}</strong>
              <small>{item.description}</small>
            </Link>
          ))}
        </div>
      </section>

      {!catalog && (
        <section className="group-list">
          {vocabularyCatalogs.map((item) => (
            <Link
              key={item.level}
              to={`/?level=${item.level}&strategy=${strategy}`}
              className="group-card entrance-card"
            >
              <span className="group-number">{item.level === 'junior' ? '初' : '雅'}</span>
              <span>
                <small>词汇入口</small>
                <strong>{item.title}</strong>
                <em>{item.description}</em>
              </span>
              <b>进入</b>
            </Link>
          ))}
        </section>
      )}

      {catalog && (
        <section className="group-list">
          {catalog.groups.map((group, index) => (
          <Link
            key={group.id}
            to={`/train?strategy=${strategy}&group=${group.id}`}
            className="group-card"
          >
            <span className="group-number">{String(index + 1).padStart(2, '0')}</span>
            <span>
              <small>{group.unit}</small>
              <strong>{group.title}</strong>
              <em>{group.description}</em>
            </span>
            <b>开始</b>
          </Link>
          ))}
        </section>
      )}

      {catalog && (
        <Link className="text-button link-button" to={`/?strategy=${strategy}`}>
          返回词汇入口
        </Link>
      )}

      <button className="text-button" onClick={() => setShowOnboarding(true)}>
        重新查看玩法说明
      </button>
    </PageShell>
  );
}

function wordById(words: VocabularyWord[], wordId: string | undefined) {
  return words.find((word) => word.id === wordId);
}

function findNextGroupInSameCatalog(group: WordGroup): WordGroup {
  const catalog = vocabularyCatalogs.find((item) =>
    item.groups.some((candidate) => candidate.id === group.id),
  );
  const groups = catalog?.groups ?? wordGroups;
  const currentIndex = groups.findIndex((item) => item.id === group.id);
  return groups[(currentIndex + 1) % groups.length];
}

function mergeStateRetest(groupId: string, word: VocabularyWord, state: TrainingWordState) {
  if (!state.needsRetest) {
    return;
  }
  mergeRetestItem({
    wordId: word.id,
    english: word.english,
    chinese: word.chinese,
    sourceGroupId: groupId,
    reasons: state.retestReasons,
  });
}

function TrainingPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const group = findWordGroup(searchParams.get('group'));
  const strategyValue = searchParams.get('strategy');
  const strategy = isStrategy(strategyValue) ? strategyValue : undefined;
  const [session, setSession] = useState<TrainingSession | undefined>(() =>
    group && strategy ? createTrainingSession(strategy, group.words) : undefined,
  );
  const sessionId = useMemo(createSessionId, []);
  const deviceId = useMemo(getDeviceId, []);
  const completionTracked = useRef(false);
  const roundStartedTracked = useRef('');
  const recallFocusTracked = useRef('');
  const [easeFeedback, setEaseFeedback] = useState('');
  const [quizFeedback, setQuizFeedback] = useState<
    { word: VocabularyWord; nextSession: TrainingSession } | undefined
  >();
  const metrics = useMemo(
    () =>
      group && strategy && session
        ? calculateMetrics(
            strategy,
            group.words.map((word) => word.id),
            session.completedRounds,
          )
        : undefined,
    [group, session, strategy],
  );
  const recallRoundKey =
    session?.stage === 'recall'
      ? `${session.completedRounds.length}:${session.currentRoundTemplate.join(',')}`
      : '';

  useEffect(() => {
    if (!group || !strategy) {
      return;
    }
    void analytics.track({
      type: 'session_started',
      sessionId,
      deviceId,
      strategy,
      groupId: group.id,
    });
  }, [deviceId, group, sessionId, strategy]);

  useEffect(() => {
    if (
      !group ||
      !strategy ||
      !session ||
      session.stage !== 'recall' ||
      roundStartedTracked.current === recallRoundKey
    ) {
      return;
    }
    roundStartedTracked.current = recallRoundKey;
    void analytics.track({
      type: 'round_started',
      sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      value: session.currentRound.length,
    });
  }, [deviceId, group, recallRoundKey, session, sessionId, strategy]);

  useEffect(() => {
    if (
      !group ||
      !strategy ||
      !session ||
      session.stage !== 'recall' ||
      !session.currentRecallWordId
    ) {
      return;
    }
    const focusKey = `${recallRoundKey}:${session.recallCursor}:${session.currentRecallWordId}`;
    if (recallFocusTracked.current === focusKey) {
      return;
    }
    recallFocusTracked.current = focusKey;
    const state = session.wordStates.find(
      (candidate) => candidate.wordId === session.currentRecallWordId,
    );
    void analytics.track({
      type: 'recall_word_focused',
      sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      wordId: session.currentRecallWordId,
      originalIndex: state?.originalIndex,
    });
  }, [deviceId, group, recallRoundKey, session, sessionId, strategy]);

  useEffect(() => {
    if (
      !group ||
      !strategy ||
      !session ||
      !metrics ||
      session.stage !== 'complete' ||
      completionTracked.current
    ) {
      return;
    }
    completionTracked.current = true;
    session.wordStates.forEach((state) => {
      const word = wordById(group.words, state.wordId);
      if (word) {
        mergeStateRetest(group.id, word, state);
      }
    });
    void analytics.track({
      type: 'session_completed',
      sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      metrics: {
        recalledUniqueWordCount: metrics.recalledUniqueWordCount,
        actualRecallSlotCount: metrics.actualRecallSlotCount,
        plannedRecallSlotCount: metrics.plannedRecallSlotCount,
        recallCoverageRate: metrics.recallCoverageRate,
        planCompletionRate: metrics.planCompletionRate,
        quizAccuracy:
          session.quizWordIds.length === 0
            ? 0
            : session.rememberedQuizWordIds.length / session.quizWordIds.length,
      },
    });
  }, [deviceId, group, metrics, session, sessionId, strategy]);

  if (!group || !strategy || !session) {
    return (
      <PageShell>
        <section className="center-card">
          <h1>这个训练链接不完整</h1>
          <p>请返回词组列表重新选择。</p>
          <Link className="primary-button link-button" to="/">
            返回首页
          </Link>
        </section>
      </PageShell>
    );
  }

  const totalWords = group.words.length;
  const progress =
    ((session.introCursor + (session.stage === 'quiz' ? totalWords : 0)) /
      Math.max(totalWords * 2, 1)) *
    100;
  const currentWord =
    session.stage === 'introduce' ? group.words[session.introCursor] : undefined;
  const trackWord = (type: string, wordId: string, value?: string | number | boolean) => {
    const word = wordById(group.words, wordId);
    void analytics.track({
      type,
      sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      wordId,
      originalIndex: session.wordStates.find((state) => state.wordId === wordId)?.originalIndex,
      value,
    });
    return word;
  };

  const persistRetestForWord = (next: TrainingSession, wordId: string) => {
    const word = wordById(group.words, wordId);
    const state = next.wordStates.find((candidate) => candidate.wordId === wordId);
    if (word && state) {
      mergeStateRetest(group.id, word, state);
    }
  };

  const confirmIntroSkip = () => {
    if (localStorage.getItem(INTRO_SKIP_CONFIRM_KEY) === 'true') {
      return true;
    }
    const confirmed = window.confirm('跳过后本轮不训练也不抽查。');
    if (confirmed) {
      localStorage.setItem(INTRO_SKIP_CONFIRM_KEY, 'true');
    }
    return confirmed;
  };

  if (currentWord) {
    return (
      <PageShell>
        <SnowballProgress value={progress} />
        <section className="word-card">
          <span className="eyebrow">
            新词 {Math.min(session.introCursor + 1, totalWords)} / {totalWords}
          </span>
          <h1 className="word-title">{currentWord.english}</h1>
          <p className="word-meaning">{currentWord.chinese}</p>
          <p className="gentle-copy">慢慢朗读 3 遍，不用着急。</p>
          <>
            <button
              className="primary-button"
              onClick={() => {
                trackWord('word_reading_completed', currentWord.id);
                setSession(submitCurrentWord(session));
              }}
            >
              朗读 3 遍后继续
            </button>
            <button
              className="secondary-button"
              onClick={() => {
                if (!confirmIntroSkip()) {
                  return;
                }
                trackWord('intro_word_skipped', currentWord.id);
                setSession(skipCurrentWordAsKnown(session));
              }}
            >
              跳过
            </button>
          </>
        </section>
      </PageShell>
    );
  }

  if (session.stage === 'recall') {
    const recallWord = wordById(group.words, session.currentRecallWordId);
    const isHinted = recallWord !== undefined && session.openHintWordId === recallWord.id;
    const skippedWords = session.wordStates
      .filter((state) => state.isRecallSkipped)
      .map((state) => wordById(group.words, state.wordId))
      .filter((word): word is VocabularyWord => Boolean(word));

    return (
      <PageShell>
        <SnowballProgress value={progress} />
        <section className="recall-header">
          <span className="eyebrow">累加复述</span>
          <h1>从第一个词开始，轻轻带一遍</h1>
          <p>只看英文回忆中文。卡住时再点提示。</p>
        </section>
        <section className="order-card">
          <div className="order-title">本轮顺序</div>
          <div className="order-strip" aria-label="本轮词序与当前位置">
            {session.currentRound.map((wordId, index) => {
              const word = wordById(group.words, wordId);
              const status =
                index < session.recallCursor
                  ? 'done'
                  : index === session.recallCursor
                    ? 'current'
                    : 'upcoming';
              return (
                <button
                  aria-label={`跳转到 ${word?.english}`}
                  className={`order-chip ${status}`}
                  key={`${wordId}-${index}`}
                  onClick={() => setSession(jumpToRecallWord(session, wordId))}
                >
                  {word?.english}
                </button>
              );
            })}
          </div>
        </section>
        {skippedWords.length > 0 && (
          <section className="skipped-topbar" aria-label="本轮已跳过">
            <span>本轮已跳过：</span>
            {skippedWords.map((word) => (
              <span className="skipped-word-item" key={word.id}>
                <span className="skipped-word-chip">
                  {word.english} {word.chinese}
                </span>
                <button
                  className="mini-button"
                  aria-label={`恢复 ${word.english}`}
                  onClick={() => {
                    trackWord('recall_word_restored', word.id);
                    setSession(restoreSessionRecallWord(session, word.id));
                  }}
                >
                  恢复
                </button>
              </span>
            ))}
          </section>
        )}
        {recallWord && (
          <section className="current-recall-card">
            <span className="eyebrow">
              当前词 {session.recallCursor + 1} / {session.currentRound.length}
            </span>
            <h2>{recallWord.english}</h2>
            {isHinted && <p className="recall-meaning">{recallWord.chinese}</p>}
            <div className="recall-actions">
              <button
                className="secondary-button"
                onClick={() => {
                  trackWord(isHinted ? 'hint_closed' : 'hint_opened', recallWord.id);
                  setSession(toggleRecallHint(session));
                }}
              >
                {isHinted ? '已提示' : '提示'}
              </button>
              <button
                className="secondary-button"
                onClick={() => {
                  if (
                    !window.confirm(
                      `确定本轮跳过 ${recallWord.english} 吗？它仍会进入本轮抽查和下次复测。`,
                    )
                  ) {
                    return;
                  }
                  const next = skipSessionRecallWord(session, recallWord.id);
                  trackWord('recall_word_skipped', recallWord.id);
                  persistRetestForWord(next, recallWord.id);
                  setSession(next);
                }}
              >
                跳过当前词
              </button>
              <button
                className="primary-button"
                onClick={() => {
                  trackWord('recall_word_completed', recallWord.id);
                  if (session.recallCursor === session.currentRound.length - 1) {
                    void analytics.track({
                      type: 'round_completed',
                      sessionId,
                      deviceId,
                      strategy,
                      groupId: group.id,
                      value: session.currentRound.length,
                    });
                  }
                  setSession(completeRecallWord(session));
                }}
              >
                继续
              </button>
            </div>
          </section>
        )}
        {!recallWord && (
          <button
            className="primary-button"
            onClick={() => setSession(completeRecallWord(session))}
          >
            继续
          </button>
        )}
      </PageShell>
    );
  }

  if (session.stage === 'quiz') {
    const quizWordId = session.quizWordIds[session.quizCursor];
    const quizWord = wordById(group.words, quizWordId);
    if (!quizWord) {
      return <Navigate to="/" replace />;
    }
    if (quizFeedback) {
      return (
        <PageShell>
          <SnowballProgress value={50 + ((session.quizCursor + 1) / session.quizWordIds.length) * 50} />
          <section className="word-card quiz-card">
            <span className="eyebrow">
              本轮抽查 {session.quizCursor + 1} / {session.quizWordIds.length}
            </span>
            <h1 className="word-title">{quizFeedback.word.english}</h1>
            <p className="word-meaning">{quizFeedback.word.chinese}</p>
            <p className="gentle-copy">先看一下中文，下一次会自动进入待复测。</p>
            <button
              className="primary-button"
              onClick={() => {
                setSession(quizFeedback.nextSession);
                setQuizFeedback(undefined);
              }}
            >
              继续抽查
            </button>
          </section>
        </PageShell>
      );
    }
    return (
      <PageShell>
        <SnowballProgress value={50 + ((session.quizCursor + 1) / session.quizWordIds.length) * 50} />
        <section className="word-card quiz-card">
          <span className="eyebrow">
            本轮抽查 {session.quizCursor + 1} / {session.quizWordIds.length}
          </span>
          <h1 className="word-title">{quizWord.english}</h1>
          <p className="gentle-copy">先在心里回答中文意思，再选择结果。</p>
          <button
            className="primary-button"
            onClick={() => {
              trackWord('quiz_answered', quizWord.id, true);
              setSession(answerCurrentQuiz(session, true));
            }}
          >
            我记得
          </button>
          <button
            className="secondary-button"
            onClick={() => {
              const next = answerCurrentQuiz(session, false);
              trackWord('quiz_answered', quizWord.id, false);
              persistRetestForWord(next, quizWord.id);
              setQuizFeedback({ word: quizWord, nextSession: next });
            }}
          >
            我不记得
          </button>
        </section>
      </PageShell>
    );
  }

  const hintedWords = session.hintedWordIds
    .map((wordId) => wordById(group.words, wordId))
    .filter((word): word is VocabularyWord => Boolean(word));
  const nextGroup = findNextGroupInSameCatalog(group);

  return (
    <PageShell>
      <section className="completion">
        <div className="completion-snowball">❄</div>
        <span className="eyebrow">本轮完成</span>
        <h1>雪球滚起来了！</h1>
        <p>你完成了这一组词。记住，轻松完成比一次全对更重要。</p>
      </section>
      {hintedWords.length > 0 && (
        <section className="review-box">
          <h2>这几个词值得再看一眼</h2>
          {hintedWords.map((word) => (
            <div key={word.id}>
              <strong>{word.english}</strong>
              <span>{word.chinese}</span>
            </div>
          ))}
        </section>
      )}
      <section className="ease-box">
        <h2>这一轮感觉怎么样？</h2>
        <div className="ease-options">
          {['很轻松', '还可以', '有点累'].map((value) => (
            <button
              className={easeFeedback === value ? 'selected' : ''}
              key={value}
              onClick={() => {
                setEaseFeedback(value);
                void analytics.track({
                  type: 'ease_feedback_submitted',
                  sessionId,
                  deviceId,
                  strategy,
                  groupId: group.id,
                  value,
                });
              }}
            >
              {value}
            </button>
          ))}
        </div>
      </section>
      <div className="action-grid">
        <button className="secondary-button" onClick={() => navigate('/')}>
          返回词组列表
        </button>
        <button
          className="primary-button"
          onClick={() => navigate(`/train?strategy=${strategy}&group=${nextGroup.id}`)}
        >
          开始下一组
        </button>
      </div>
    </PageShell>
  );
}

function RetestPage() {
  const [items, setItems] = useState<RetestItem[]>(() => loadRetestItems());
  const [rememberedCount, setRememberedCount] = useState(0);
  const sessionId = useMemo(createSessionId, []);
  const deviceId = useMemo(getDeviceId, []);
  const startTracked = useRef(false);
  const completionTracked = useRef(false);
  const current = items[0];

  useEffect(() => {
    if (startTracked.current) {
      return;
    }
    startTracked.current = true;
    void analytics.track({
      type: 'retest_started',
      sessionId,
      deviceId,
      value: items.length,
    });
  }, [deviceId, items.length, sessionId]);

  useEffect(() => {
    if (!startTracked.current || items.length > 0 || completionTracked.current) {
      return;
    }
    completionTracked.current = true;
    void analytics.track({
      type: 'retest_completed',
      sessionId,
      deviceId,
      value: rememberedCount,
    });
  }, [deviceId, items.length, rememberedCount, sessionId]);

  if (!current) {
    const remainingRetestCount = loadRetestItems().length;
    return (
      <PageShell>
        <section className="center-card">
          <div className="completion-snowball">✓</div>
          <h1>本次复测完成</h1>
          <p>
            {remainingRetestCount > 0
              ? `${remainingRetestCount} 个词会留到下次继续复测。`
              : rememberedCount > 0
                ? `这次重新记住了 ${rememberedCount} 个词，待复测词已经清空。`
                : '现在没有需要复测的词。'}
          </p>
          <Link className="primary-button link-button" to="/">
            返回词组列表
          </Link>
        </section>
      </PageShell>
    );
  }

  const answer = (remembered: boolean) => {
    void analytics.track({
      type: 'retest_answered',
      sessionId,
      deviceId,
      wordId: current.wordId,
      groupId: current.sourceGroupId,
      value: remembered,
    });
    if (remembered) {
      removeRetestItem(current.wordId);
      setRememberedCount((count) => count + 1);
    }
    setItems((remaining) => remaining.slice(1));
  };

  return (
    <PageShell>
      <section className="word-card quiz-card">
        <span className="eyebrow">待复测 · 剩余 {items.length} 个</span>
        <h1 className="word-title">{current.english}</h1>
        <p className="gentle-copy">先回忆中文意思，再选择结果。</p>
        <button className="primary-button" onClick={() => answer(true)}>
          我记得
        </button>
        <button className="secondary-button" onClick={() => answer(false)}>
          我不记得，下次再来
        </button>
      </section>
    </PageShell>
  );
}

function TrainingRoute() {
  const location = useLocation();
  return <TrainingPage key={location.search} />;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/train" element={<TrainingRoute />} />
      <Route path="/retest" element={<RetestPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
