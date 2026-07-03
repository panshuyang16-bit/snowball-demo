import {
  type CSSProperties,
  type WheelEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { getBookProgress, updateBookProgress } from './core/bookProgress';
import { createSessionId, getDeviceId } from './core/identity';
import {
  getLearningSettings,
  getLearningStrategy,
  saveLearningSettings,
  saveLearningStrategy as persistLearningStrategy,
} from './core/learningSettings';
import {
  ensureParticipantProfile,
  getParticipantProfile,
  updateParticipantDisplayName,
} from './core/participant';
import {
  loadRetestItems,
  mergeRetestItem,
} from './core/retest';
import {
  buttonClickKey,
  flattenButtonClickCounts,
  recordButtonClick,
  type ButtonClickCounts,
  type ButtonClickStage,
} from './core/buttonMetrics';
import {
  answerCurrentQuiz,
  completeRecallWord,
  createTrainingSession,
  getCompletionQuizReviewItems,
  jumpToRecallWord,
  requeueRememberedQuizWord,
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
  answerReviewForgotten,
  answerReviewRemembered,
  buildTodayReviewQueue,
  createInitialReviewItemsForTraining,
  deferReviewItem,
} from './core/reviewPool';
import { getOverdueDays, getStageLabel, getTodayLocalDate } from './core/reviewSchedule';
import {
  clearStudySessionDraft,
  loadStudySessionDraft,
  saveStudySessionDraft,
} from './core/studySessionDraft';
import { exportEventsCsv, exportParticipantsCsv } from './core/testAnalytics';
import {
  addWarehouseItem,
  loadWarehouseItems,
  removeWarehouseItem,
} from './core/warehouse';
import {
  findCatalog,
  findWordGroup,
  vocabularyCatalogs,
  wordGroups,
  type VocabularyLevel,
  type WordGroup,
} from './data/wordGroups';
import type { BookId, OfficialBookId, RuntimeWordBookItem } from './data/lexicon';
import { buildRuntimeWordGroup, buildRuntimeWordGroups } from './data/wordbookImport';
import {
  DEFAULT_OFFICIAL_BOOK_ID,
  findOfficialWordBook,
  isOfficialBookId,
  loadRuntimeWordBook,
  officialWordBooks,
} from './data/wordbookRegistry';

const ONBOARDING_KEY = 'snowball-words:onboarding-seen';
const INTRO_SKIP_CONFIRM_KEY = 'snowball-words:intro-skip-confirmed';
const LEARNING_STRATEGY_KEY = 'snowball-words:learning-strategy';
const CURRENT_CATALOG_KEY = 'snowball-words:current-catalog';
const CURRENT_BOOK_KEY = 'snowball-words:current-book:v1';
const STRATEGIES: Strategy[] = [
  'baseline',
  'reverse-balance',
  'sliding-window',
  'spaced-queue',
];
const DEFAULT_LEARNING_STRATEGY: Strategy = 'sliding-window';
const DEFAULT_CATALOG_LEVEL: VocabularyLevel = 'ielts';
const LEARNING_MODE_OPTIONS: Array<{
  value: Strategy;
  label: string;
  description: string;
}> = [
  {
    value: 'sliding-window',
    label: '无痛模式',
    description: '默认模式。每轮只带最近几个词，节奏更轻，更容易坚持。',
  },
  {
    value: 'reverse-balance',
    label: '微痛模式',
    description: '正向练完再反向补齐，训练量更高，适合想多练一轮的时候。',
  },
];

function isStrategy(value: string | null): value is Strategy {
  return STRATEGIES.includes(value as Strategy);
}

function isLearningStrategy(value: string | null): value is Strategy {
  return value === 'sliding-window' || value === 'reverse-balance';
}

function getStoredLearningStrategy(): Strategy {
  return getLearningStrategy();
}

function saveLearningStrategy(strategy: Strategy) {
  persistLearningStrategy(strategy);
}

function wordAnalyticsFields(word: VocabularyWord | undefined) {
  if (!word) {
    return {};
  }

  return {
    membershipId: word.membershipId ?? word.id,
    wordId: word.wordId,
    entryId: word.entryId,
    bookId: word.bookId,
  };
}

function reviewItemAnalyticsFields(item: RetestItem | undefined) {
  if (!item) {
    return {};
  }

  return {
    membershipId: item.membershipId ?? item.wordId,
    wordId: item.lexiconWordId,
    entryId: item.entryId,
    bookId: item.bookId,
  };
}

function groupBookId(group: WordGroup | undefined): string | undefined {
  return (group as { bookId?: string } | undefined)?.bookId;
}

function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function getStoredCatalog() {
  const storedLevel = localStorage.getItem(CURRENT_CATALOG_KEY);
  return findCatalog(storedLevel) ?? findCatalog(DEFAULT_CATALOG_LEVEL) ?? vocabularyCatalogs[0];
}

function saveCurrentCatalogLevel(level: VocabularyLevel) {
  localStorage.setItem(CURRENT_CATALOG_KEY, level);
}

function getStoredOfficialBookId(): OfficialBookId {
  const stored = localStorage.getItem(CURRENT_BOOK_KEY);
  return findOfficialWordBook(stored)?.bookId ?? DEFAULT_OFFICIAL_BOOK_ID;
}

function saveCurrentOfficialBookId(bookId: OfficialBookId) {
  localStorage.setItem(CURRENT_BOOK_KEY, bookId);
}

function learningModeLabel(strategy: Strategy) {
  return LEARNING_MODE_OPTIONS.find((option) => option.value === strategy)?.label ?? '无痛模式';
}

type WordFitKind = 'english' | 'chinese';
type WordFitStyle = CSSProperties & {
  '--word-max-size': string;
  '--word-min-size': string;
};

function countDisplayUnits(text: string, kind: WordFitKind) {
  return Array.from(text.trim()).reduce((total, character) => {
    if (character === ' ') {
      return total + 0.35;
    }
    if (/[\u4e00-\u9fff]/.test(character)) {
      return total + 1;
    }
    if (kind === 'english' && /[a-z]/i.test(character)) {
      return total + 0.9;
    }
    if (/[-'’]/.test(character)) {
      return total + 0.45;
    }
    return total + 0.65;
  }, 0);
}

function getWordFitStyle(text: string, kind: WordFitKind): WordFitStyle {
  const units = countDisplayUnits(text, kind);
  if (kind === 'chinese') {
    const maxSize =
      units <= 3 ? 52 : units <= 5 ? 48 : units <= 8 ? 42 : units <= 12 ? 36 : 30;
    return {
      '--word-max-size': `${maxSize}px`,
      '--word-min-size': '28px',
    };
  }

  const maxSize =
    units <= 5 ? 72 : units <= 7 ? 64 : units <= 9 ? 54 : units <= 12 ? 44 : units <= 16 ? 36 : 31;
  return {
    '--word-max-size': `${maxSize}px`,
    '--word-min-size': '30px',
  };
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

function playWordPronunciation(english: string) {
  if (
    typeof window === 'undefined' ||
    !window.speechSynthesis ||
    typeof window.SpeechSynthesisUtterance === 'undefined'
  ) {
    return;
  }

  const utterance = new window.SpeechSynthesisUtterance(english);
  utterance.lang = 'en-US';
  utterance.rate = 0.88;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function scrollOrderStripHorizontally(event: WheelEvent<HTMLDivElement>) {
  const strip = event.currentTarget;
  if (strip.scrollWidth <= strip.clientWidth) {
    return;
  }

  const delta =
    Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  strip.scrollLeft += delta;
  event.preventDefault();
}

function PageShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <main className="app-shell">
      <header className="brand">
        <Link to="/" className="brand-link">
          <span className="brand-mark">S</span>
          <span>
            <strong>Snowball</strong>
            <small>无痛背单词</small>
          </span>
        </Link>
        <button className="back-button" onClick={() => navigate(-1)}>
          返回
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
  const [showOnboarding, setShowOnboarding] = useState(
    () => localStorage.getItem(ONBOARDING_KEY) !== 'true',
  );
  const [currentBookId, setCurrentBookId] = useState<OfficialBookId>(
    getStoredOfficialBookId,
  );
  const [isBookPickerOpen, setIsBookPickerOpen] = useState(false);
  const legacyCatalog = findCatalog(searchParams.get('level'));
  const legacyLearningMode = searchParams.get('mode') === 'learn';
  const retestCount = buildTodayReviewQueue(loadRetestItems()).length;
  const currentBook = findOfficialWordBook(currentBookId) ?? officialWordBooks[0];

  const chooseBook = (bookId: OfficialBookId) => {
    saveCurrentOfficialBookId(bookId);
    setCurrentBookId(bookId);
    setIsBookPickerOpen(false);
  };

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

  if (legacyCatalog || legacyLearningMode) {
    const target = legacyCatalog ? `/topics?level=${legacyCatalog.level}` : `/topics?book=${currentBook.bookId}`;
    return <Navigate to={target} replace />;
  }

  return (
    <main className="home-shell">
      <section className="snowball-logo-panel" aria-label="Snowball">
        <div className="logo-kicker">WINTER ACCUMULATION</div>
        <h1>Snowball</h1>
        <div className="logo-wave">~</div>
      </section>

      {retestCount > 0 && (
        <Link to="/retest" className="today-review-card">
          <span>
            <strong>今日复习</strong>
            <small>{retestCount} 个词等你滚回来</small>
          </span>
          <b>开始</b>
        </Link>
      )}

      <section className="momentum-card" aria-label="雪球动量">
        <div className="momentum-orbit">
          <span className="momentum-flake one" />
          <span className="momentum-flake two" />
          <span className="momentum-flake three" />
          <strong>0</strong>
          <small>TOTAL MOMENTUM</small>
        </div>
      </section>

      <section className="home-action-card">
        <div className="home-action-topline">
          <div className="book-selector-wrap">
            <button
              className="book-selector"
              aria-expanded={isBookPickerOpen}
              aria-label="切换词书"
              onClick={() => setIsBookPickerOpen((isOpen) => !isOpen)}
            >
              {currentBook.shortName}
              <span aria-hidden="true">▾</span>
            </button>
            {isBookPickerOpen && (
              <div className="book-picker-menu" aria-label="词书列表">
                {officialWordBooks.map((book) => (
                  <button
                    key={book.bookId}
                    className={book.bookId === currentBook.bookId ? 'active' : ''}
                    onClick={() => chooseBook(book.bookId)}
                  >
                    <strong>{book.shortName}</strong>
                    <small>{book.name} · {book.usableItems} 词</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <Link className="settings-dot-button card-settings-button" to="/settings" aria-label="学习设置">
            ...
          </Link>
        </div>
        <div className="home-action-row">
          <Link className="outline-action" to={`/topics?book=${currentBook.bookId}`}>
            开始滚雪球
          </Link>
          <Link className="outline-action compact" to="/infinite">
            无限
          </Link>
        </div>
      </section>

      <HomeTabBar active="snowball" />
    </main>
  );
}

function OfficialTopicSelectionPage({ bookId }: { bookId: OfficialBookId }) {
  const book = findOfficialWordBook(bookId);
  const [items, setItems] = useState<RuntimeWordBookItem[] | undefined>();
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(getLearningSettings);
  const strategy = settings.strategy;

  useEffect(() => {
    saveCurrentOfficialBookId(bookId);
    let isMounted = true;
    setItems(undefined);
    setError('');
    loadRuntimeWordBook(bookId)
      .then((loadedItems) => {
        if (isMounted) {
          setItems(loadedItems);
        }
      })
      .catch((loadError) => {
        console.error(loadError);
        if (isMounted) {
          setError('词书加载失败，请稍后重试。');
        }
      });
    return () => {
      isMounted = false;
    };
  }, [bookId]);

  if (!book) {
    return (
      <PageShell>
        <section className="center-card">
          <h1>词书不存在</h1>
          <p>请返回首页重新选择词书。</p>
          <Link className="primary-button link-button" to="/">
            返回首页
          </Link>
        </section>
      </PageShell>
    );
  }

  const progress = getBookProgress(bookId);
  const startIndex = items ? Math.min(progress.nextBookOrder, items.length) : 0;
  const groups = items
    ? buildRuntimeWordGroups(
        bookId,
        items,
        startIndex,
        settings.groupCount,
        settings.wordsPerGroup,
      )
    : [];

  const saveSettings = (next: Partial<typeof settings>) => {
    const updated = { ...settings, ...next };
    saveLearningSettings(updated);
    setSettings(getLearningSettings());
  };

  return (
    <PageShell>
      <section className="page-hero">
        <span className="eyebrow">正式词书</span>
        <h1>{book.shortName}</h1>
        <p>
          {book.name} · 可学习 {book.usableItems} 词。当前从第 {startIndex + 1} 个词开始。
        </p>
      </section>

      <section className="settings-panel">
        <h2>本次学习设置</h2>
        <div className="mode-choice-list">
          {[1, 2, 3, 4, 5].map((count) => (
            <button
              key={count}
              className={settings.groupCount === count ? 'active' : ''}
              onClick={() => saveSettings({ groupCount: count })}
            >
              <span>
                <strong>{count} 组</strong>
                <small>本次连续学习 {count} 个雪球小组</small>
              </span>
              <b>{settings.groupCount === count ? '当前' : '选择'}</b>
            </button>
          ))}
        </div>
        <div className="mode-choice-list compact-choice-list">
          {[5, 10, 15, 20].map((count) => (
            <button
              key={count}
              className={settings.wordsPerGroup === count ? 'active' : ''}
              onClick={() => saveSettings({ wordsPerGroup: count })}
            >
              <span>
                <strong>每组 {count} 个</strong>
                <small>按 {count} 个词切出一个临时训练组</small>
              </span>
              <b>{settings.wordsPerGroup === count ? '当前' : '选择'}</b>
            </button>
          ))}
        </div>
        <p className="gentle-copy">
          {settings.groupCount} 组 × 每组 {settings.wordsPerGroup} 个 ={' '}
          {settings.groupCount * settings.wordsPerGroup} 个词
        </p>
      </section>

      {error && (
        <section className="center-card">
          <h2>{error}</h2>
        </section>
      )}

      {!items && !error && (
        <section className="center-card">
          <h2>正在加载词书...</h2>
        </section>
      )}

      {items && groups.length === 0 && (
        <section className="center-card">
          <h2>这本词书已经滚到末尾了</h2>
          <p>当前不会自动回绕到开头，避免重复训练。</p>
        </section>
      )}

      {groups.length > 0 && (
        <section className="group-list topic-group-list">
          {groups.map((group, index) => (
            <Link
              key={group.id}
              to={`/train?strategy=${strategy}&book=${bookId}&start=${group.startIndex}&size=${group.wordsPerGroup}`}
              className="group-card"
            >
              <span className="group-number">{String(index + 1).padStart(2, '0')}</span>
              <span>
                <small>{group.words.length} 个词</small>
                <strong>{book.shortName} {group.unit}</strong>
                <em>{group.words[0]?.english} → {group.words.at(-1)?.english}</em>
              </span>
              <b>开始</b>
            </Link>
          ))}
        </section>
      )}
    </PageShell>
  );
}

function LegacyTopicSelectionPage({ level }: { level: string | null }) {
  const selectedCatalog = findCatalog(level) ?? getStoredCatalog();
  const strategy = getStoredLearningStrategy();

  useEffect(() => {
    saveCurrentCatalogLevel(selectedCatalog.level);
  }, [selectedCatalog.level]);

  return (
    <PageShell>
      <section className="page-hero">
        <span className="eyebrow">主题选择</span>
        <h1>选择今天要滚的词组</h1>
        <p>
          当前训练为 {learningModeLabel(strategy)}。如果想调整训练强度，可以去右上角学习设置。
        </p>
      </section>

      <section className="group-list topic-group-list">
        {selectedCatalog.groups.map((group, index) => (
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
    </PageShell>
  );
}

function TopicSelectionPage() {
  const [searchParams] = useSearchParams();
  const bookParam = searchParams.get('book');
  if (isOfficialBookId(bookParam)) {
    return <OfficialTopicSelectionPage bookId={bookParam} />;
  }
  if (!searchParams.get('level')) {
    return <Navigate to={`/topics?book=${getStoredOfficialBookId()}`} replace />;
  }
  return <LegacyTopicSelectionPage level={searchParams.get('level')} />;
}

function LearningSettingsPage() {
  const [settings, setSettings] = useState(getLearningSettings);
  const [participantProfile, setParticipantProfile] = useState(
    () => ensureParticipantProfile().profile,
  );
  const strategy = settings.strategy;
  const retestCount = buildTodayReviewQueue(loadRetestItems()).length;

  const saveSettings = (next: Partial<typeof settings>) => {
    saveLearningSettings({ ...settings, ...next });
    setSettings(getLearningSettings());
  };

  const chooseStrategy = (nextStrategy: Strategy) => {
    saveSettings({ strategy: nextStrategy });
  };

  const saveDisplayName = (displayName: string) => {
    setParticipantProfile(updateParticipantDisplayName(displayName));
  };

  return (
    <PageShell>
      <section className="page-hero settings-hero">
        <span className="eyebrow">学习设置</span>
        <h1>把雪球调成你今天能接受的重量</h1>
        <p>默认是无痛模式。想更扎实一点，再切到微痛模式。</p>
      </section>

      <section className="settings-panel">
        <h2>训练模式</h2>
        <div className="mode-choice-list">
          {LEARNING_MODE_OPTIONS.map((option) => (
            <button
              key={option.value}
              className={strategy === option.value ? 'active' : ''}
              aria-pressed={strategy === option.value}
              onClick={() => chooseStrategy(option.value)}
            >
              <span>
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </span>
              <b>{strategy === option.value ? '当前' : '切换'}</b>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-panel">
        <h2>训练数量</h2>
        <div className="mode-choice-list compact-choice-list">
          {[1, 2, 3, 4, 5].map((count) => (
            <button
              key={count}
              className={settings.groupCount === count ? 'active' : ''}
              aria-pressed={settings.groupCount === count}
              onClick={() => saveSettings({ groupCount: count })}
            >
              <span>
                <strong>{count} 组</strong>
                <small>本次连续学习 {count} 个雪球小组</small>
              </span>
              <b>{settings.groupCount === count ? '当前' : '选择'}</b>
            </button>
          ))}
        </div>
        <div className="mode-choice-list compact-choice-list">
          {[5, 10, 15, 20].map((count) => (
            <button
              key={count}
              className={settings.wordsPerGroup === count ? 'active' : ''}
              aria-pressed={settings.wordsPerGroup === count}
              onClick={() => saveSettings({ wordsPerGroup: count })}
            >
              <span>
                <strong>每组 {count} 个</strong>
                <small>按 {count} 个词切出一个临时训练组</small>
              </span>
              <b>{settings.wordsPerGroup === count ? '当前' : '选择'}</b>
            </button>
          ))}
        </div>
        <p className="gentle-copy">
          当前：{settings.groupCount} 组 × 每组 {settings.wordsPerGroup} 个 ={' '}
          {settings.groupCount * settings.wordsPerGroup} 个词
        </p>
      </section>

      <section className="settings-panel">
        <h2>复习</h2>
        <Link className="settings-row" to="/retest">
          <span>
            <strong>今日复习</strong>
            <small>
              {retestCount > 0
                ? `${retestCount} 个词需要复习`
                : '现在没有待复习词，也可以进入查看'}
            </small>
          </span>
          <b>进入</b>
        </Link>
        <Link className="settings-row" to="/warehouse">
          <span>
            <strong>雪球仓库</strong>
            <small>被你标记为太熟的词会放在这里，训练时默认不再出现。</small>
          </span>
          <b>查看</b>
        </Link>
      </section>

      <section className="settings-panel">
        <h2>测试身份</h2>
        <label className="settings-field">
          <span>测试编号或昵称</span>
          <input
            aria-label="测试编号或昵称"
            value={participantProfile.displayName}
            onChange={(event) => saveDisplayName(event.target.value)}
          />
        </label>
        <p className="gentle-copy">
          participantId：{participantProfile.participantId}
        </p>
      </section>

      <section className="settings-panel">
        <h2>数据导出</h2>
        <div className="action-grid">
          <button
            className="secondary-button"
            onClick={() => downloadCsv('events.csv', exportEventsCsv())}
          >
            导出 events.csv
          </button>
          <button
            className="secondary-button"
            onClick={() => downloadCsv('participants.csv', exportParticipantsCsv())}
          >
            导出 participants.csv
          </button>
        </div>
        <p className="gentle-copy">V1 测试版仅导出本机 localStorage 数据，不包含手机号、真实姓名或地理位置。</p>
      </section>
    </PageShell>
  );
}

function HomeTabBar({ active }: { active: 'snowball' | 'profile' | 'wordquest' }) {
  return (
    <nav className="home-tabbar" aria-label="底部导航">
      <Link className={active === 'snowball' ? 'active' : ''} to="/">
        <span />
        <small>snowball</small>
      </Link>
      <Link className={active === 'profile' ? 'active' : ''} to="/profile">
        <span />
        <small>profile</small>
      </Link>
      <Link className={active === 'wordquest' ? 'active' : ''} to="/wordquest">
        <span />
        <small>wordquest</small>
      </Link>
    </nav>
  );
}

function wordById(words: VocabularyWord[], wordId: string | undefined) {
  return words.find((word) => word.id === wordId);
}

function getCompletionSectionRows(priorityCount: number, remainingCount: number) {
  const maxVisibleRows = 9;
  const smallSectionLimit = Math.floor(maxVisibleRows / 2);

  if (priorityCount === 0) {
    return {
      priority: 0,
      remaining: Math.min(remainingCount, maxVisibleRows),
    };
  }

  if (remainingCount === 0) {
    return {
      priority: Math.min(priorityCount, maxVisibleRows),
      remaining: 0,
    };
  }

  if (priorityCount <= smallSectionLimit) {
    return {
      priority: priorityCount,
      remaining: Math.min(remainingCount, maxVisibleRows - priorityCount),
    };
  }

  if (remainingCount <= smallSectionLimit) {
    return {
      priority: Math.min(priorityCount, maxVisibleRows - remainingCount),
      remaining: remainingCount,
    };
  }

  return {
    priority: Math.ceil(maxVisibleRows / 2),
    remaining: Math.floor(maxVisibleRows / 2),
  };
}

function findNextGroupInSameCatalog(group: WordGroup): WordGroup {
  const catalog = vocabularyCatalogs.find((item) =>
    item.groups.some((candidate) => candidate.id === group.id),
  );
  const groups = catalog?.groups ?? wordGroups;
  const currentIndex = groups.findIndex((item) => item.id === group.id);
  return groups[(currentIndex + 1) % groups.length];
}

function getStaticTrainingUrl(group: WordGroup, strategy: Strategy) {
  return `/train?strategy=${strategy}&group=${group.id}`;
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

interface TrainingPageContentProps {
  group?: WordGroup;
  strategy?: Strategy;
  getNextGroup?: (group: WordGroup) => WordGroup | undefined;
  getTrainingUrl?: (group: WordGroup, strategy: Strategy) => string;
  onSessionCompleted?: (session: TrainingSession, group: WordGroup) => void;
}

function TrainingPageContent({
  group,
  strategy,
  getNextGroup = findNextGroupInSameCatalog,
  getTrainingUrl = getStaticTrainingUrl,
  onSessionCompleted,
}: TrainingPageContentProps) {
  const navigate = useNavigate();
  const [warehouseItems, setWarehouseItems] = useState(() => loadWarehouseItems());
  const initialDraft = useMemo(
    () => (group && strategy ? loadStudySessionDraft(group.id, strategy) : undefined),
    [group, strategy],
  );
  const sessionId = useMemo(
    () => initialDraft?.sessionId ?? createSessionId(),
    [initialDraft?.sessionId],
  );
  const [session, setSession] = useState<TrainingSession | undefined>(() =>
    initialDraft?.session ??
    (group && strategy
      ? createTrainingSession(
          strategy,
          group.words,
          loadWarehouseItems().map((item) => item.wordId),
        )
      : undefined),
  );
  const deviceId = useMemo(getDeviceId, []);
  const completionTracked = useRef(false);
  const roundStartedTracked = useRef('');
  const recallFocusTracked = useRef('');
  const phaseTracked = useRef('');
  const buttonClickCounts = useRef<ButtonClickCounts>({});
  const startedAt = useRef(Date.now());
  const [easeFeedback, setEaseFeedback] = useState('');
  const [showCompletionChinese, setShowCompletionChinese] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<
    {
      word: VocabularyWord;
      nextSession: TrainingSession;
      answer: 'remembered' | 'forgotten' | 'later';
    } | undefined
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
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
    });
    void analytics.track({
      type: 'study_plan_started',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
    });
  }, [deviceId, group, sessionId, strategy]);

  useEffect(() => {
    if (!group || !strategy || !initialDraft) {
      return;
    }
    void analytics.track({
      type: 'study_session_resumed',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
      payload: {
        resumedStage: initialDraft.session.stage,
      },
    });
  }, [deviceId, group, initialDraft, sessionId, strategy]);

  useEffect(() => {
    if (!group || !strategy || !session) {
      return;
    }
    if (session.stage === 'complete') {
      clearStudySessionDraft(group.id, strategy);
      return;
    }
    saveStudySessionDraft({
      sessionId,
      groupId: group.id,
      strategy,
      session,
      savedAt: new Date().toISOString(),
    });
  }, [group, session, sessionId, strategy]);

  useEffect(() => {
    if (!group || !strategy || !session || session.stage === 'complete') {
      return;
    }
    const interrupt = () => {
      void analytics.track({
        type: 'study_session_interrupted',
        sessionId,
        groupSessionId: sessionId,
        deviceId,
        strategy,
        groupId: group.id,
        bookId: groupBookId(group),
        payload: {
          stage: session.stage,
          durationMs: Date.now() - startedAt.current,
        },
      });
    };
    window.addEventListener('beforeunload', interrupt);
    return () => window.removeEventListener('beforeunload', interrupt);
  }, [deviceId, group, session, sessionId, strategy]);

  useEffect(() => {
    if (!group || !strategy || !session) {
      return;
    }
    const phaseKey = `${session.stage}:${session.quizRound}:${session.completedRounds.length}`;
    if (phaseTracked.current === phaseKey) {
      return;
    }
    phaseTracked.current = phaseKey;
    void analytics.track({
      type: 'training_phase_entered',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
      payload: {
        phase: session.stage,
        quizRound: session.stage === 'quiz' ? session.quizRound : undefined,
      },
    });
  }, [deviceId, group, session, sessionId, strategy]);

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
    createInitialReviewItemsForTraining({
      words: group.words,
      wordStates: session.wordStates,
      sourceGroupId: group.id,
      learnedAt: getTodayLocalDate(),
      forgottenWordIds: session.forgottenQuizWordIds,
      deferredWordIds: session.quizDeferredWordIds,
      retryCounts: session.quizRetryCounts,
      selfCorrectionCounts: session.quizSelfCorrectionCounts,
    }).forEach(mergeRetestItem);
    onSessionCompleted?.(session, group);
    const completedWordCount = session.wordStates.filter((state) => !state.isKnownSkipped).length;
    const forgottenCount = session.forgottenQuizWordIds.length;
    const deferredCount = session.quizDeferredWordIds.length;
    const firstCorrectCount = session.rememberedQuizWordIds.filter(
      (wordId) => (session.quizRetryCounts[wordId] ?? 0) === 0,
    ).length;
    const summaryPayload = {
      completedWordCount,
      firstCorrectCount,
      forgottenCount,
      deferredCount,
      durationMs: Date.now() - startedAt.current,
    };
    void analytics.track({
      type: 'group_completed',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
      payload: summaryPayload,
    });
    void analytics.track({
      type: 'study_session_completed',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
      payload: summaryPayload,
    });
    void analytics.track({
      type: 'session_completed',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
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
        ...flattenButtonClickCounts(buttonClickCounts.current),
      },
    });
  }, [deviceId, group, metrics, onSessionCompleted, session, sessionId, strategy]);

  const totalWords = group?.words.length ?? 0;
  const progress =
    session && totalWords > 0
      ? ((session.introCursor + (session.stage === 'quiz' ? totalWords : 0)) /
          Math.max(totalWords * 2, 1)) *
        100
      : 0;
  const currentWord =
    session?.stage === 'introduce' && group ? group.words[session.introCursor] : undefined;

  useEffect(() => {
    if (!currentWord) {
      return;
    }
    playWordPronunciation(currentWord.english);
  }, [currentWord?.id, currentWord?.english]);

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

  const trackWord = (type: string, wordId: string, value?: string | number | boolean) => {
    const word = wordById(group.words, wordId);
    void analytics.track({
      type,
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
      wordId,
      ...wordAnalyticsFields(word),
      originalIndex: session.wordStates.find((state) => state.wordId === wordId)?.originalIndex,
      value,
    });
    return word;
  };

  const trackButtonClick = (
    stage: ButtonClickStage,
    buttonId: string,
    wordId?: string,
  ) => {
    buttonClickCounts.current = recordButtonClick(
      buttonClickCounts.current,
      stage,
      buttonId,
    );
    void analytics.track({
      type: 'button_clicked',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      bookId: groupBookId(group),
      stage,
      buttonId,
      wordId,
      ...wordAnalyticsFields(wordById(group.words, wordId)),
      originalIndex: wordId
        ? session.wordStates.find((state) => state.wordId === wordId)?.originalIndex
        : undefined,
      value: buttonClickCounts.current[buttonClickKey(stage, buttonId)],
    });
  };

  const persistRetestForWord = (next: TrainingSession, wordId: string) => {
    const word = wordById(group.words, wordId);
    const state = next.wordStates.find((candidate) => candidate.wordId === wordId);
    if (word && state) {
      mergeStateRetest(group.id, word, state);
    }
  };

  const trackQuizAnswered = (
    word: VocabularyWord,
    answer: 'remembered' | 'forgotten' | 'deferred',
  ) => {
    const attemptIndex = (session.quizRetryCounts[word.id] ?? 0) + 1;
    void analytics.track({
      type: 'quiz_answered',
      sessionId,
      groupSessionId: sessionId,
      deviceId,
      strategy,
      groupId: group.id,
      ...wordAnalyticsFields(word),
      payload: {
        answer,
        attemptIndex,
        isFirstAttempt: attemptIndex === 1,
        phase: 'quiz',
        quizRound: session.quizRound,
      },
    });
  };

  const confirmIntroSkip = () => {
    if (localStorage.getItem(INTRO_SKIP_CONFIRM_KEY) === 'true') {
      return true;
    }
    const confirmed = window.confirm('放入雪球仓库后，这个词本轮不训练也不抽查。你之后可以在学习设置里移出。');
    if (confirmed) {
      localStorage.setItem(INTRO_SKIP_CONFIRM_KEY, 'true');
    }
    return confirmed;
  };

  const moveWordToWarehouse = (word: VocabularyWord) => {
    addWarehouseItem({
      wordId: word.id,
      english: word.english,
      chinese: word.chinese,
      sourceGroupId: group.id,
    });
    setWarehouseItems(loadWarehouseItems());
  };

  if (currentWord) {
    return (
      <PageShell>
        <section className="training-stage intro-stage">
          <SnowballProgress value={progress} />
          <section className="training-word-panel intro-word-panel">
            <div className="intro-card-topline">
              <span className="intro-count-pill">
                新词 {Math.min(session.introCursor + 1, totalWords)} / {totalWords}
              </span>
              <button
                className="skip-pill intro-skip-pill"
                aria-label="太熟了，放入雪球仓库"
                onClick={() => {
                  trackButtonClick('introduce', 'skip', currentWord.id);
                  if (!confirmIntroSkip()) {
                    return;
                  }
                  moveWordToWarehouse(currentWord);
                  trackWord('word_marked_known', currentWord.id);
                  trackWord('intro_word_skipped', currentWord.id);
                  setSession(skipCurrentWordAsKnown(session));
                }}
              >
                太熟了
              </button>
            </div>
            <div className="intro-word-stack">
              <h1
                className="training-word-title"
                style={getWordFitStyle(currentWord.english, 'english')}
              >
                {currentWord.english}
              </h1>
              <div className="intro-phonetic-row" aria-label="音标位置预留">
                <span className="phonetic-placeholder" aria-hidden="true" />
                <button
                  className="phonetic-audio-button"
                  aria-label={`播放 ${currentWord.english} 音标行读音`}
                  onClick={() => {
                    trackButtonClick('introduce', 'play_audio', currentWord.id);
                    playWordPronunciation(currentWord.english);
                  }}
                >
                  <i aria-hidden="true" />
                </button>
              </div>
              <div className="snow-divider" aria-hidden="true">
                <span />
                <b>❄</b>
                <span />
              </div>
              <p
                className="training-word-meaning"
                style={getWordFitStyle(currentWord.chinese, 'chinese')}
              >
                {currentWord.chinese}
              </p>
              <button
                className="intro-audio-pill"
                aria-label={`播放 ${currentWord.english} 读音`}
                onClick={() => {
                  trackButtonClick('introduce', 'play_audio', currentWord.id);
                  playWordPronunciation(currentWord.english);
                }}
              >
                <span className="speaker-symbol" aria-hidden="true">▮</span>
                <i aria-hidden="true" />
              </button>
            </div>
          </section>
          <button
            className="training-primary-button"
            onClick={() => {
              trackButtonClick('introduce', 'reading_completed', currentWord.id);
              trackWord('word_reading_completed', currentWord.id);
              setSession(submitCurrentWord(session));
            }}
          >
            朗读 3 遍后继续
          </button>
        </section>
      </PageShell>
    );
  }

  if (session.stage === 'recall') {
    const recallWord = wordById(group.words, session.currentRecallWordId);
    const isHinted = recallWord !== undefined && session.openHintWordId === recallWord.id;
    const recallStateByWordId = new Map(
      session.wordStates.map((state) => [state.wordId, state]),
    );
    const currentRoundIndexByWordId = new Map(
      session.currentRound.map((wordId, index) => [wordId, index]),
    );
    const recallOrderWordIds = session.currentRoundTemplate.filter((wordId) => {
      const state = recallStateByWordId.get(wordId);
      return (
        !state?.isKnownSkipped &&
        (currentRoundIndexByWordId.has(wordId) || Boolean(state?.isRecallSkipped))
      );
    });

    return (
      <PageShell>
        <section className="training-stage recall-stage">
          <SnowballProgress value={progress} />
          <section className="order-card recall-order-card">
            <div
              className="order-strip"
              aria-label="本轮词序与当前位置"
              onWheel={scrollOrderStripHorizontally}
            >
            {recallOrderWordIds.map((wordId, index) => {
              const word = wordById(group.words, wordId);
              const state = recallStateByWordId.get(wordId);
              const activeIndex = currentRoundIndexByWordId.get(wordId) ?? -1;
              const isSkipped = Boolean(state?.isRecallSkipped);
              const status =
                isSkipped
                  ? 'skipped'
                  : wordId === session.currentRecallWordId
                    ? 'current'
                    : activeIndex >= 0 && activeIndex < session.recallCursor
                      ? 'done'
                      : 'upcoming';
              return (
                <button
                  aria-label={`${isSkipped ? '恢复' : '跳转到'} ${word?.english}`}
                  className={`order-chip ${status}`}
                  key={`${wordId}-${index}`}
                  disabled={!word || (!isSkipped && activeIndex < 0)}
                  onClick={() => {
                    if (!word) {
                      return;
                    }
                    if (isSkipped) {
                      trackButtonClick('recall', 'restore', word.id);
                      trackWord('recall_word_restored', word.id);
                      setSession(restoreSessionRecallWord(session, word.id));
                      return;
                    }
                    trackButtonClick('recall', 'order_jump', wordId);
                    setSession(jumpToRecallWord(session, wordId));
                  }}
                >
                  <span className="order-chip-text">{word?.english}</span>
                </button>
              );
            })}
            </div>
          </section>
          {recallWord && (
            <>
              <section className="training-word-panel recall-word-panel">
                <button
                  className="skip-pill recall-skip-pill"
                  onClick={() => {
                    trackButtonClick('recall', 'skip', recallWord.id);
                    if (
                      !window.confirm(
                        `确定本次复述先跳过 ${recallWord.english} 吗？它仍会进入本轮抽查。`,
                      )
                    ) {
                      return;
                    }
                    const next = skipSessionRecallWord(session, recallWord.id);
                    trackWord('recall_skipped', recallWord.id);
                    trackWord('recall_word_skipped', recallWord.id);
                    setSession(next);
                  }}
                >
                  跳过
                </button>
                <span className="eyebrow">
                  当前词 {session.recallCursor + 1} / {session.currentRound.length}
                </span>
                <div className="training-word-line centered">
                  <h2
                    className="training-word-title"
                    style={getWordFitStyle(recallWord.english, 'english')}
                  >
                    {recallWord.english}
                  </h2>
                  <button
                    className="inline-audio-button"
                    aria-label={`播放 ${recallWord.english} 读音`}
                    onClick={() => {
                      trackButtonClick('recall', 'play_audio', recallWord.id);
                      playWordPronunciation(recallWord.english);
                    }}
                  >
                    <span>音频</span>
                    <i aria-hidden="true" />
                  </button>
                </div>
                {isHinted && (
                  <p
                    className="training-word-meaning recall-meaning"
                    style={getWordFitStyle(recallWord.chinese, 'chinese')}
                  >
                    {recallWord.chinese}
                  </p>
                )}
              </section>
              <div className="recall-actions">
              <button
                className="training-secondary-button"
                onClick={() => {
                  trackButtonClick(
                    'recall',
                    isHinted ? 'hint_close' : 'hint_open',
                    recallWord.id,
                  );
                  if (!isHinted) {
                    trackWord('recall_hint_used', recallWord.id);
                  }
                  trackWord(isHinted ? 'hint_closed' : 'hint_opened', recallWord.id);
                  setSession(toggleRecallHint(session));
                }}
              >
                {isHinted ? '已提示' : '提示'}
              </button>
              <button
                className="training-primary-button"
                onClick={() => {
                  trackButtonClick('recall', 'continue', recallWord.id);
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
            </>
          )}
          {!recallWord && (
            <button
              className="training-primary-button"
              onClick={() => {
                trackButtonClick('recall', 'continue_empty');
                setSession(completeRecallWord(session));
              }}
            >
              继续
            </button>
          )}
        </section>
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
      const isRememberedFeedback = quizFeedback.answer === 'remembered';
      const feedbackCopy =
        quizFeedback.answer === 'remembered'
          ? '先看一下中文，确认没有背串；如果记错了，可以把它拉回抽查。'
          : quizFeedback.answer === 'later'
            ? '这个词已经进入复习池，本轮先放过它。'
            : '先看一下中文，它会进入下一轮随机抽查。';
      return (
        <PageShell>
          <SnowballProgress value={50 + ((session.quizCursor + 1) / session.quizWordIds.length) * 50} />
          <section className="word-card quiz-card">
            <span className="eyebrow">
              第 {session.quizRound} 轮抽查 {session.quizCursor + 1} / {session.quizWordIds.length}
            </span>
            <h1 className="word-title">{quizFeedback.word.english}</h1>
            <p className="word-meaning">{quizFeedback.word.chinese}</p>
            <p className="gentle-copy">{feedbackCopy}</p>
            {isRememberedFeedback && (
              <button
                className="secondary-button"
                onClick={() => {
                  trackButtonClick('quiz', 'mistaken', quizFeedback.word.id);
                  void analytics.track({
                    type: 'quiz_self_corrected',
                    sessionId,
                    groupSessionId: sessionId,
                    deviceId,
                    strategy,
                    groupId: group.id,
                    ...wordAnalyticsFields(quizFeedback.word),
                    payload: {
                      phase: 'quiz',
                      previousAnswer: 'remembered',
                    },
                  });
                  trackWord('quiz_answer_corrected', quizFeedback.word.id, false);
                  setSession(
                    requeueRememberedQuizWord(
                      quizFeedback.nextSession,
                      quizFeedback.word.id,
                    ),
                  );
                  setQuizFeedback(undefined);
                }}
              >
                记错了
              </button>
            )}
            <button
              className="primary-button"
              onClick={() => {
                trackButtonClick('quiz', 'continue_after_feedback', quizFeedback.word.id);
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
            第 {session.quizRound} 轮抽查 {session.quizCursor + 1} / {session.quizWordIds.length}
          </span>
          <h1 className="word-title">{quizWord.english}</h1>
          <p className="gentle-copy">先在心里回答中文意思，再选择结果。</p>
          <button
            className="primary-button"
            onClick={() => {
              trackButtonClick('quiz', 'remembered', quizWord.id);
              trackQuizAnswered(quizWord, 'remembered');
              setQuizFeedback({
                word: quizWord,
                nextSession: answerCurrentQuiz(session, 'remembered'),
                answer: 'remembered',
              });
            }}
          >
            我记得
          </button>
          <button
            className="secondary-button"
            onClick={() => {
              trackButtonClick('quiz', 'forgotten', quizWord.id);
              const next = answerCurrentQuiz(session, 'forgotten');
              trackQuizAnswered(quizWord, 'forgotten');
              setQuizFeedback({ word: quizWord, nextSession: next, answer: 'forgotten' });
            }}
          >
            我不记得
          </button>
          {session.quizRound > 1 && (
            <button
              className="text-button"
              onClick={() => {
                trackButtonClick('quiz', 'later', quizWord.id);
                const next = answerCurrentQuiz(session, 'later');
                trackQuizAnswered(quizWord, 'deferred');
                persistRetestForWord(next, quizWord.id);
                setQuizFeedback({ word: quizWord, nextSession: next, answer: 'later' });
              }}
            >
              下次再背
            </button>
          )}
        </section>
      </PageShell>
    );
  }

  const completionQuizReviewItems = getCompletionQuizReviewItems(session)
    .map((item) => ({
      ...item,
      word: wordById(group.words, item.wordId),
    }))
    .filter((item): item is typeof item & { word: VocabularyWord } => Boolean(item.word));
  const priorityCompletionItems = completionQuizReviewItems.filter(
    (item) => item.status !== 'first-round-remembered',
  );
  const rememberedCompletionItems = completionQuizReviewItems.filter(
    (item) => item.status === 'first-round-remembered',
  );
  const completionSectionRows = getCompletionSectionRows(
    priorityCompletionItems.length,
    rememberedCompletionItems.length,
  );
  const completionWordListStyle = {
    '--priority-visible-rows': completionSectionRows.priority,
    '--remaining-visible-rows': completionSectionRows.remaining,
  } as CSSProperties;
  const nextGroup = getNextGroup(group);
  const reviewWordIds = new Set(
    session.wordStates.filter((state) => state.needsRetest).map((state) => state.wordId),
  );

  return (
    <PageShell>
      <section className="completion">
        <div className="completion-snowball">❄</div>
        <span className="eyebrow">本轮完成</span>
        <h1>雪球滚起来了！</h1>
        <p>你完成了这一组词。记住，轻松完成比一次全对更重要。</p>
      </section>
      <section
        aria-label="完成页词表复盘"
        className="review-box completion-word-list"
        style={completionWordListStyle}
      >
        <div className="completion-list-header">
          <h2>这几个词值得再看一眼</h2>
          <button
            className="mini-button"
            onClick={() => setShowCompletionChinese((isVisible) => !isVisible)}
          >
            {showCompletionChinese ? '隐藏中文' : '显示中文'}
          </button>
        </div>
        <div
          aria-label="优先展示的词"
          className="completion-word-section priority-section"
        >
          {priorityCompletionItems.map(({ word, status }) => {
            const needsReview = reviewWordIds.has(word.id);
            return (
              <div
                className={`completion-word-row quiz-review-${status} ${
                  needsReview ? 'needs-review' : ''
                }`}
                key={word.id}
              >
                <strong>{word.english}</strong>
                {showCompletionChinese && <span>{word.chinese}</span>}
              </div>
            );
          })}
        </div>
        <div className="completion-section-divider" aria-hidden="true" />
        <div
          aria-label="剩余所有的词"
          className="completion-word-section remaining-section"
        >
          {rememberedCompletionItems.map(({ word }) => (
            <div className="completion-word-row" key={word.id}>
                <strong>{word.english}</strong>
                {showCompletionChinese && <span>{word.chinese}</span>}
            </div>
          ))}
        </div>
      </section>
      <section className="ease-box">
        <h2>这一轮感觉怎么样？</h2>
        <div className="ease-options">
          {[
            { value: '很轻松', buttonId: 'ease_easy' },
            { value: '还可以', buttonId: 'ease_ok' },
            { value: '有点累', buttonId: 'ease_tired' },
          ].map(({ value, buttonId }) => (
            <button
              className={easeFeedback === value ? 'selected' : ''}
              key={value}
              onClick={() => {
                trackButtonClick('completion', buttonId);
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
        <button
          className="secondary-button"
          onClick={() => {
            trackButtonClick('completion', 'back_to_groups');
            navigate('/');
          }}
        >
          返回首页
        </button>
        {nextGroup ? (
          <button
            className="primary-button"
            onClick={() => {
              trackButtonClick('completion', 'start_next_group');
              navigate(getTrainingUrl(nextGroup, strategy));
            }}
          >
            下一组
          </button>
        ) : (
          <button
            className="primary-button"
            onClick={() => {
              trackButtonClick('completion', 'back_to_groups_when_finished');
              navigate('/');
            }}
          >
            回到首页
          </button>
        )}
      </div>
    </PageShell>
  );
}

type RuntimeTrainingGroup = NonNullable<ReturnType<typeof buildRuntimeWordGroup>>;

function runtimeTrainingUrl(group: WordGroup, strategy: Strategy) {
  const runtimeGroup = group as RuntimeTrainingGroup;
  return `/train?strategy=${strategy}&book=${runtimeGroup.bookId}&start=${runtimeGroup.startIndex}&size=${runtimeGroup.wordsPerGroup}`;
}

function OfficialTrainingPage({
  bookId,
  strategy,
  startIndex,
  wordsPerGroup,
}: {
  bookId: OfficialBookId;
  strategy?: Strategy;
  startIndex: number;
  wordsPerGroup: number;
}) {
  const [items, setItems] = useState<RuntimeWordBookItem[] | undefined>();
  const [error, setError] = useState('');

  useEffect(() => {
    saveCurrentOfficialBookId(bookId);
    let isMounted = true;
    setItems(undefined);
    setError('');
    loadRuntimeWordBook(bookId)
      .then((loadedItems) => {
        if (isMounted) {
          setItems(loadedItems);
        }
      })
      .catch((loadError) => {
        console.error(loadError);
        if (isMounted) {
          setError('词书加载失败，请返回重新选择。');
        }
      });
    return () => {
      isMounted = false;
    };
  }, [bookId]);

  if (error) {
    return (
      <PageShell>
        <section className="center-card">
          <h1>{error}</h1>
          <Link className="primary-button link-button" to="/">
            返回首页
          </Link>
        </section>
      </PageShell>
    );
  }

  if (!items) {
    return (
      <PageShell>
        <section className="center-card">
          <h1>正在加载词书...</h1>
        </section>
      </PageShell>
    );
  }

  const group = buildRuntimeWordGroup(bookId, items, startIndex, wordsPerGroup);
  const nextStartIndex = group ? group.startIndex + group.words.length : startIndex;
  const getNextRuntimeGroup = () =>
    buildRuntimeWordGroup(bookId, items, nextStartIndex, wordsPerGroup);

  return (
    <TrainingPageContent
      group={group}
      strategy={strategy}
      getNextGroup={getNextRuntimeGroup}
      getTrainingUrl={runtimeTrainingUrl}
      onSessionCompleted={() => {
        updateBookProgress(bookId, nextStartIndex);
      }}
    />
  );
}

function TrainingPage() {
  const [searchParams] = useSearchParams();
  const strategyValue = searchParams.get('strategy');
  const strategy = isStrategy(strategyValue) ? strategyValue : undefined;
  const bookParam = searchParams.get('book');

  if (isOfficialBookId(bookParam)) {
    return (
      <OfficialTrainingPage
        bookId={bookParam}
        strategy={strategy}
        startIndex={Number(searchParams.get('start') ?? 0)}
        wordsPerGroup={Number(searchParams.get('size') ?? 5)}
      />
    );
  }

  return (
    <TrainingPageContent
      group={findWordGroup(searchParams.get('group'))}
      strategy={strategy}
    />
  );
}

function WarehousePage() {
  const [items, setItems] = useState(() => loadWarehouseItems());

  const restoreWord = (wordId: string) => {
    removeWarehouseItem(wordId);
    setItems(loadWarehouseItems());
  };

  return (
    <PageShell>
      <section className="page-hero">
        <span className="eyebrow">雪球仓库</span>
        <h1>太熟的词先放在这里</h1>
        <p>仓库里的词不会进入新词、复述和抽查。移出后，下次选择对应词组时会重新出现。</p>
      </section>
      {items.length === 0 ? (
        <section className="center-card">
          <h2>现在仓库是空的</h2>
          <p>训练时点“太熟了，放入雪球仓库”的词会出现在这里。</p>
        </section>
      ) : (
        <section className="review-box warehouse-list">
          {items.map((item) => (
            <div key={item.wordId}>
              <span>
                <strong>{item.english}</strong>
                <small>{item.chinese}</small>
              </span>
              <button className="mini-button" onClick={() => restoreWord(item.wordId)}>
                移出
              </button>
            </div>
          ))}
        </section>
      )}
    </PageShell>
  );
}

function RetestPage() {
  const [items, setItems] = useState<RetestItem[]>(() =>
    buildTodayReviewQueue(loadRetestItems()),
  );
  const [reviewFeedback, setReviewFeedback] = useState<
    { original: RetestItem; updated: RetestItem } | undefined
  >();
  const [rememberedCount, setRememberedCount] = useState(0);
  const sessionId = useMemo(createSessionId, []);
  const deviceId = useMemo(getDeviceId, []);
  const startTracked = useRef(false);
  const completionTracked = useRef(false);
  const buttonClickCounts = useRef<ButtonClickCounts>({});
  const failedTodayWordIds = useRef<Set<string>>(new Set());
  const reviewAttemptCounts = useRef<Record<string, number>>({});
  const reviewStartedAt = useRef(Date.now());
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
    void analytics.track({
      type: 'review_session_started',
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
      metrics: flattenButtonClickCounts(buttonClickCounts.current),
    });
    void analytics.track({
      type: 'review_session_completed',
      sessionId,
      deviceId,
      value: rememberedCount,
      metrics: flattenButtonClickCounts(buttonClickCounts.current),
      payload: {
        completedWordCount: rememberedCount,
        forgottenCount: failedTodayWordIds.current.size,
        durationMs: Date.now() - reviewStartedAt.current,
      },
    });
  }, [deviceId, items.length, rememberedCount, sessionId]);

  const trackRetestButtonClick = (buttonId: string) => {
    buttonClickCounts.current = recordButtonClick(
      buttonClickCounts.current,
      'retest',
      buttonId,
    );
    void analytics.track({
      type: 'button_clicked',
      sessionId,
      deviceId,
      stage: 'retest',
      buttonId,
      wordId: current?.wordId,
      ...reviewItemAnalyticsFields(current),
      groupId: current?.sourceGroupId,
      value: buttonClickCounts.current[buttonClickKey('retest', buttonId)],
    });
  };

  const trackReviewAnswered = (item: RetestItem, answer: 'remembered' | 'forgotten' | 'deferred') => {
    const attemptIndex = (reviewAttemptCounts.current[item.wordId] ?? 0) + 1;
    reviewAttemptCounts.current[item.wordId] = attemptIndex;
    const actualReviewedAt = getTodayLocalDate();
    void analytics.track({
      type: 'review_answered',
      sessionId,
      deviceId,
      groupId: item.sourceGroupId,
      ...reviewItemAnalyticsFields(item),
      payload: {
        answer,
        attemptIndex,
        isFirstAttempt: attemptIndex === 1,
        scheduledDueAt: item.dueAt,
        actualReviewedAt,
        overdueDays: getOverdueDays(item.dueAt, actualReviewedAt),
        reviewStage: getStageLabel(item.stageIndex),
      },
    });
  };

  if (!current) {
    const remainingRetestCount = buildTodayReviewQueue(loadRetestItems()).length;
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
    trackRetestButtonClick(remembered ? 'remembered' : 'forgotten');
    trackReviewAnswered(current, remembered ? 'remembered' : 'forgotten');
    void analytics.track({
      type: 'retest_answered',
      sessionId,
      deviceId,
      wordId: current.wordId,
      ...reviewItemAnalyticsFields(current),
      groupId: current.sourceGroupId,
      value: remembered,
    });
    if (remembered) {
      if (!failedTodayWordIds.current.has(current.wordId)) {
        const updated = answerReviewRemembered(current);
        mergeRetestItem(updated);
        void analytics.track({
          type: 'review_stage_advanced',
          sessionId,
          deviceId,
          wordId: current.wordId,
          ...reviewItemAnalyticsFields(current),
          groupId: current.sourceGroupId,
          stage: String(current.stageIndex),
          value: updated.stageIndex,
        });
      }
      setRememberedCount((count) => count + 1);
      setItems((remaining) => remaining.slice(1));
      return;
    }
    const updated = answerReviewForgotten(current);
    failedTodayWordIds.current.add(current.wordId);
    mergeRetestItem(updated);
    setReviewFeedback({ original: current, updated });
    void analytics.track({
      type: 'review_card_requeued',
      sessionId,
      deviceId,
      wordId: current.wordId,
      ...reviewItemAnalyticsFields(current),
      groupId: current.sourceGroupId,
      stage: String(current.stageIndex),
      dueAt: updated.dueAt,
      value: false,
    });
  };

  const continueAfterForgotten = () => {
    if (!reviewFeedback) {
      return;
    }
    trackRetestButtonClick('continue_after_feedback');
    setItems((remaining) => [...remaining.slice(1), reviewFeedback.updated]);
    setReviewFeedback(undefined);
  };

  const deferAfterForgotten = () => {
    if (!reviewFeedback) {
      return;
    }
    trackRetestButtonClick('later');
    const updated = deferReviewItem(reviewFeedback.updated);
    mergeRetestItem(updated);
    trackReviewAnswered(reviewFeedback.original, 'deferred');
    void analytics.track({
      type: 'review_card_deferred',
      sessionId,
      deviceId,
      wordId: updated.wordId,
      ...reviewItemAnalyticsFields(updated),
      groupId: updated.sourceGroupId,
      stage: String(updated.stageIndex),
      dueAt: updated.dueAt,
      value: 'deferred',
    });
    setItems((remaining) => remaining.slice(1));
    setReviewFeedback(undefined);
  };

  if (reviewFeedback) {
    return (
      <PageShell>
        <section className="word-card quiz-card">
          <span className="eyebrow">今日复习 · 先看一下答案</span>
          <h1 className="word-title">{reviewFeedback.original.english}</h1>
          <p className="word-meaning">{reviewFeedback.original.chinese}</p>
          <p className="gentle-copy">这个词今天先不升级阶段。你可以继续本轮再试一次，或者留到明天优先复习。</p>
          <button className="primary-button" onClick={continueAfterForgotten}>
            继续本轮
          </button>
          <button className="secondary-button" onClick={deferAfterForgotten}>
            下次再背
          </button>
        </section>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <section className="word-card quiz-card">
        <span className="eyebrow">今日复习 · 剩余 {items.length} 个</span>
        <h1 className="word-title">{current.english}</h1>
        <p className="gentle-copy">先回忆中文意思，再选择结果。</p>
        <button className="primary-button" onClick={() => answer(true)}>
          我记得
        </button>
        <button className="secondary-button" onClick={() => answer(false)}>
          我不记得
        </button>
      </section>
    </PageShell>
  );
}

function InfiniteModePage() {
  return (
    <PageShell>
      <section className="hero compact">
        <span className="eyebrow">无限雪球</span>
        <h1>持续加入新词，自行决定何时结束。</h1>
        <p>
          这个入口会使用固定容量滑动窗口，避免复述量随着词数越来越多而快速变重。
          当前先开放入口说明，完整加词训练流程会单独实现。
        </p>
      </section>
      <section className="center-card">
        <h2>内部策略：无痛模式</h2>
        <p>
          无限雪球会沿用无痛模式的固定窗口复述逻辑，每轮只带固定范围内的词，
          让训练可以持续加词，但不把压力堆到最后。
        </p>
        <Link className="primary-button link-button" to="/topics">
          先去主题选择
        </Link>
        <Link className="text-button link-button" to="/">
          返回训练入口
        </Link>
      </section>
    </PageShell>
  );
}

function PlaceholderPage({
  title,
  description,
  active,
}: {
  title: string;
  description: string;
  active: 'profile' | 'wordquest';
}) {
  return (
    <main className="home-shell placeholder-shell">
      <header className="home-topbar">
        <Link className="plain-back-link" to="/">
          返回
        </Link>
        <Link className="settings-dot-button" to="/settings" aria-label="学习设置">
          ...
        </Link>
      </header>
      <section className="placeholder-card">
        <span className="eyebrow">Coming later</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </section>
      <HomeTabBar active={active} />
    </main>
  );
}

function TrainingRoute() {
  const location = useLocation();
  return <TrainingPage key={location.search} />;
}

function AppAnalyticsLifecycle() {
  useEffect(() => {
    const { created, profile } = ensureParticipantProfile();
    if (created) {
      void analytics.track({
        type: 'participant_created',
        payload: {
          displayName: profile.displayName,
        },
      });
    }
    void analytics.track({
      type: 'app_opened',
    });
  }, []);

  return null;
}

export function App() {
  return (
    <>
      <AppAnalyticsLifecycle />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/topics" element={<TopicSelectionPage />} />
        <Route path="/settings" element={<LearningSettingsPage />} />
        <Route path="/train" element={<TrainingRoute />} />
        <Route path="/infinite" element={<InfiniteModePage />} />
        <Route path="/warehouse" element={<WarehousePage />} />
        <Route
          path="/profile"
          element={
            <PlaceholderPage
              active="profile"
              title="Profile 还没开放"
              description="这里以后可以放学习记录、词书进度和个人设置。"
            />
          }
        />
        <Route
          path="/wordquest"
          element={
            <PlaceholderPage
              active="wordquest"
              title="WordQuest 还没开放"
              description="这里以后承接 Snowball 记住后的词汇使用训练。"
            />
          }
        />
        <Route path="/retest" element={<RetestPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
