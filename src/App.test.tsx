import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./core/appAnalytics', () => ({
  analytics: {
    track: vi.fn(() => Promise.resolve()),
    trackEvent: vi.fn(() => Promise.resolve()),
  },
}));

import { App } from './App';
import { analytics } from './core/appAnalytics';
import { loadRetestItems, saveRetestItems } from './core/retest';
import { addDaysLocal, getTodayLocalDate, getTomorrowLocalDate } from './core/reviewSchedule';
import type { RetestItem } from './core/types';

const WAREHOUSE_BUTTON = '太熟了，放入雪球仓库';

function reviewItem(overrides: Partial<RetestItem> & Pick<RetestItem, 'wordId'>): RetestItem {
  return {
    wordId: overrides.wordId,
    membershipId: overrides.membershipId,
    lexiconWordId: overrides.lexiconWordId,
    entryId: overrides.entryId,
    bookId: overrides.bookId,
    english: overrides.english ?? overrides.wordId,
    chinese: overrides.chinese ?? '释义',
    sourceGroupId: overrides.sourceGroupId ?? 'unit-1-a',
    reasons: overrides.reasons ?? ['quiz-forgotten'],
    stageIndex: overrides.stageIndex ?? 0,
    dueAt: overrides.dueAt ?? '2026-06-17',
    risk: overrides.risk ?? 'normal',
    learnedAt: overrides.learnedAt ?? '2026-06-16',
    lastReviewedAt: overrides.lastReviewedAt,
    lastFirstAttemptResult: overrides.lastFirstAttemptResult,
    lapseCount: overrides.lapseCount ?? 0,
    initialLearningResult: overrides.initialLearningResult,
    retryCount: overrides.retryCount ?? 0,
    selfCorrectionCount: overrides.selfCorrectionCount ?? 0,
  };
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        cancel: vi.fn(),
        speak: vi.fn(),
      },
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: class SpeechSynthesisUtterance {
        lang = '';
        rate = 1;
        text: string;

        constructor(text: string) {
          this.text = text;
        }
      },
    });
  });

  it('shows onboarding once before revealing the group list', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('先认识一个新词')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '开始体验' }));

    expect(screen.getByRole('heading', { name: 'Snowball' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '切换词书' })).toHaveTextContent('CET4');
    expect(screen.getByRole('link', { name: '开始滚雪球' })).toBeInTheDocument();
  });

  it('opens the junior vocabulary entrance with unit-based groups from the spreadsheet', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/topics?level=junior']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('主题选择')).toBeInTheDocument();
    expect(screen.getByText('选择今天要滚的词组')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /初中词汇/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /雅思词汇/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Animal Friends')[0]).toBeInTheDocument();
    expect(screen.getByText('Unit 1 · 1/3')).toBeInTheDocument();
  });

  it('shows the expanded IELTS vocabulary groups', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/topics?level=ielts']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('选择今天要滚的词组')).toBeInTheDocument();
    expect(screen.getByText('科技与媒体')).toBeInTheDocument();
    expect(screen.getByText('健康与生活方式')).toBeInTheDocument();
    expect(screen.getByText('IELTS 5')).toBeInTheDocument();
  });

  it('switches the current official wordbook from the home book dropdown', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: '开始滚雪球' })).toHaveAttribute(
      'href',
      '/topics?book=cet4-v1',
    );

    fireEvent.click(screen.getByRole('button', { name: '切换词书' }));
    fireEvent.click(screen.getByRole('button', { name: /CET6/ }));

    expect(localStorage.getItem('snowball-words:current-book:v1')).toBe('cet6-v1');
    expect(screen.getByRole('button', { name: '切换词书' })).toHaveTextContent('CET6');
    expect(screen.getByRole('link', { name: '开始滚雪球' })).toHaveAttribute(
      'href',
      '/topics?book=cet6-v1',
    );
  });

  it('shows the three official wordbooks from the home book picker', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: '切换词书' })).toHaveTextContent('CET4');
    expect(screen.getByRole('link', { name: '开始滚雪球' })).toHaveAttribute(
      'href',
      '/topics?book=cet4-v1',
    );

    fireEvent.click(screen.getByRole('button', { name: '切换词书' }));

    expect(screen.getByRole('button', { name: /CET4/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /CET6/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /考研/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /IELTS9988/ })).not.toBeInTheDocument();
  });

  it('builds dynamic official wordbook groups from local progress and learning settings', async () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem(
      'snowball-words:learning-settings:v1',
      JSON.stringify({ strategy: 'sliding-window', groupCount: 2, wordsPerGroup: 5 }),
    );

    render(
      <MemoryRouter initialEntries={['/topics?book=cet4-v1']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('CET4')).toBeInTheDocument();
    expect(screen.getByText(/2 组 × 每组 5 个 = 10 个词/)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /1-5/ })).toHaveAttribute(
      'href',
      '/train?strategy=sliding-window&book=cet4-v1&start=0&size=5',
    );
    expect(screen.getByRole('link', { name: /6-10/ })).toHaveAttribute(
      'href',
      '/train?strategy=sliding-window&book=cet4-v1&start=5&size=5',
    );
  });

  it('opens an official runtime wordbook training group', async () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&book=cet4-v1&start=0&size=5']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('cancel')).toBeInTheDocument();
    expect(screen.getByText('取消， 撤销； 删去')).toBeInTheDocument();
    expect(localStorage.getItem('snowball-words:current-book:v1')).toBe('cet4-v1');
  });

  it('tracks app open for the lightweight test participant', async () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    const track = vi.mocked(analytics.track);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'app_opened',
        }),
      );
    });
  });

  it('tracks official quiz answers with membership id and attempt metadata', async () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem('snowball-words:intro-skip-confirmed', 'true');
    const track = vi.mocked(analytics.track);

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&book=cet4-v1&start=0&size=1']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('cancel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    for (let index = 1; index < 5; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    }
    fireEvent.click(await screen.findByRole('button', { name: '我记得' }));

    expect(track).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'quiz_answered',
        groupSessionId: expect.any(String),
        bookId: 'cet4-v1',
        membershipId: 'cet4-v1:word-cancel',
        wordId: 'word-cancel',
        entryId: expect.stringMatching(/^entry-cancel/),
        payload: expect.objectContaining({
          answer: 'remembered',
          attemptIndex: 1,
          isFirstAttempt: true,
          phase: 'quiz',
        }),
      }),
    );
  });

  it('shows the main snowball actions on the home page', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: '学习设置' })).toHaveAttribute(
      'href',
      '/settings',
    );
    expect(screen.getByRole('link', { name: '开始滚雪球' })).toHaveAttribute(
      'href',
      '/topics?book=cet4-v1',
    );
    expect(screen.getByRole('link', { name: '无限' })).toHaveAttribute(
      'href',
      '/infinite',
    );
  });

  it('moves learning mode choices into learning settings', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('学习设置')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /无痛模式/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: /微痛模式/ }));
    expect(localStorage.getItem('snowball-words:learning-strategy')).toBe('reverse-balance');
  });

  it('persists group count and words per group from learning settings', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /3 组/ }));
    fireEvent.click(screen.getByRole('button', { name: /每组 10 个/ }));

    expect(
      JSON.parse(localStorage.getItem('snowball-words:learning-settings:v1') ?? '{}'),
    ).toMatchObject({
      strategy: 'sliding-window',
      groupCount: 3,
      wordsPerGroup: 10,
    });
    expect(screen.getByText(/当前：3 组 × 每组 10 个 = 30 个词/)).toBeInTheDocument();
  });

  it('shows participant identity and CSV export actions in learning settings', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('测试身份')).toBeInTheDocument();
    expect(screen.getByLabelText('测试编号或昵称')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导出 events.csv' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导出 participants.csv' })).toBeInTheDocument();
  });

  it('uses the selected learning setting when opening a topic group', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem('snowball-words:learning-strategy', 'reverse-balance');

    render(
      <MemoryRouter initialEntries={['/topics?level=ielts']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /学术表达/ })).toHaveAttribute(
      'href',
      '/train?strategy=reverse-balance&group=unit-1-a',
    );
  });

  it('opens the infinite snowball entrance placeholder', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/infinite']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: '持续加入新词，自行决定何时结束。' })).toBeInTheDocument();
    expect(screen.getByText('内部策略：无痛模式')).toBeInTheDocument();
    expect(screen.getByText(/完整加词训练流程会单独实现/)).toBeInTheDocument();
  });

  it('shows a retest entry when the browser has pending words', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    saveRetestItems([
      {
        wordId: 'unit-1-a-analyse',
        english: 'analyse',
        chinese: '分析',
        sourceGroupId: 'unit-1-a',
        reasons: ['quiz-forgotten'],
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('今日复习')).toBeInTheDocument();
    expect(screen.getByText('1 个词等你滚回来')).toBeInTheDocument();
  });

  it('hides the home review entry when stored words are not due yet', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    saveRetestItems([
      reviewItem({
        wordId: 'future',
        english: 'future',
        chinese: '未来',
        dueAt: '2099-01-01',
        risk: 'deferred',
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByText('今日复习')).not.toBeInTheDocument();
  });

  it('opens a strategy training link and advances from reading to recall', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('analyse')).toBeInTheDocument();
    expect(screen.getByText('分析')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));

    expect(screen.getByLabelText('本轮词序与当前位置')).toBeInTheDocument();
    expect(screen.getByText('当前词 1 / 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '继续' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '跳过' })).toBeInTheDocument();
  });

  it('restores an unfinished study session on the same training link', async () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    const track = vi.mocked(analytics.track);

    const firstRender = render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    await waitFor(() => {
      expect(localStorage.getItem('snowball-words:study-session-draft:v1')).toContain(
        '"stage":"recall"',
      );
    });
    firstRender.unmount();

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('本轮词序与当前位置')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'study_session_resumed',
        payload: expect.objectContaining({
          resumedStage: 'recall',
        }),
      }),
    );
  });

  it('automatically plays the new word pronunciation and allows replay', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(window.speechSynthesis.speak).toHaveBeenLastCalledWith(
      expect.objectContaining({
        lang: 'en-US',
        rate: 0.88,
        text: 'analyse',
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: '播放 analyse 读音' }));

    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(2);
  });

  it('summarizes button clicks by training stage when a session completes', async () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem('snowball-words:intro-skip-confirmed', 'true');
    const track = vi.mocked(analytics.track);

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '播放 analyse 读音' }));
    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    for (let index = 1; index < 10; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    }
    fireEvent.click(screen.getByRole('button', { name: '我记得' }));
    fireEvent.click(screen.getByRole('button', { name: '继续抽查' }));

    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'session_completed',
          metrics: expect.objectContaining({
            'button.introduce.play_audio': 1,
            'button.introduce.reading_completed': 1,
            'button.introduce.skip': 9,
            'button.recall.continue': 1,
            'button.quiz.remembered': 1,
          }),
        }),
      );
    });
    expect(track).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'button_clicked',
        stage: 'introduce',
        buttonId: 'reading_completed',
        value: 1,
      }),
    );
  });

  it('starts a fresh session when continuing to the next group', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    for (let index = 0; index < 10; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    }
    fireEvent.click(screen.getByRole('button', { name: '下一组' }));

    expect(screen.getByText('urbanisation')).toBeInTheDocument();
    expect(screen.getByText('城市化')).toBeInTheDocument();
  });

  it('only asks for intro skip confirmation the first time', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));

    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('toggles the highlighted recall hint open and closed', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    expect(screen.queryByText('分析')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '提示' }));
    expect(screen.getByText('分析')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '已提示' }));
    expect(screen.queryByText('分析')).not.toBeInTheDocument();
  });

  it('auto-closes a recall hint when the next recall step starts', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '提示' }));
    expect(screen.getByText('分析')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));

    expect(screen.queryByText('分析')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '提示' })).toBeInTheDocument();
  });

  it('keeps a skipped recall word in the order strip and restores it in place', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));

    expect(screen.queryByLabelText('本轮已跳过')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '恢复 analyse' })).toHaveClass(
      'skipped',
    );

    fireEvent.click(screen.getByRole('button', { name: '恢复 analyse' }));

    expect(screen.getByRole('button', { name: '跳转到 analyse' })).toHaveClass(
      'current',
    );
    expect(screen.getByRole('heading', { name: 'analyse' })).toBeInTheDocument();
  });

  it('jumps to a selected word from the recall order board', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));

    fireEvent.click(screen.getByRole('button', { name: '跳转到 analyse' }));

    expect(screen.getByRole('heading', { name: 'analyse' })).toBeInTheDocument();
  });

  it('hides internal metrics from the completion page', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem('snowball-words:intro-skip-confirmed', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    for (let index = 0; index < 10; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    }

    expect(screen.queryByText('词覆盖率')).not.toBeInTheDocument();
    expect(screen.queryByText('计划完成率')).not.toBeInTheDocument();
    expect(screen.queryByText('复述词位数')).not.toBeInTheDocument();
  });

  it('reveals the Chinese meaning after choosing not remembered in quiz', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem('snowball-words:intro-skip-confirmed', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    for (let index = 1; index < 10; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    }

    fireEvent.click(screen.getByRole('button', { name: '我不记得' }));

    expect(screen.getByText('分析')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '继续抽查' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '下次再背' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '继续抽查' }));

    expect(screen.getByRole('button', { name: '下次再背' })).toBeInTheDocument();
  });

  it('adds effective trained words to next-day D1 after session completion', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem('snowball-words:intro-skip-confirmed', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    for (let index = 1; index < 10; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    }
    fireEvent.click(screen.getByRole('button', { name: '我记得' }));
    fireEvent.click(screen.getByRole('button', { name: '继续抽查' }));

    expect(loadRetestItems()).toEqual([
      expect.objectContaining({
        wordId: 'unit-1-a-analyse',
        stageIndex: 0,
        dueAt: getTomorrowLocalDate(),
        risk: 'first-pass',
        initialLearningResult: 'first-pass',
      }),
    ]);
  });

  it('splits completion words into problem words and first-round remembered words', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    localStorage.setItem('snowball-words:intro-skip-confirmed', 'true');

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    for (let index = 1; index < 10; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: WAREHOUSE_BUTTON }));
    }
    fireEvent.click(screen.getByRole('button', { name: '我记得' }));
    fireEvent.click(screen.getByRole('button', { name: '继续抽查' }));

    const completionCard = screen.getByLabelText('完成页词表复盘');
    const priorityArea = screen.getByLabelText('优先展示的词');
    const remainingArea = screen.getByLabelText('剩余所有的词');

    expect(screen.getByRole('heading', { name: '这几个词值得再看一眼' })).toBeInTheDocument();
    expect(priorityArea.compareDocumentPosition(remainingArea)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(completionCard).toContainElement(priorityArea);
    expect(completionCard).toContainElement(remainingArea);
    expect(priorityArea).not.toHaveTextContent('analyse');
    expect(remainingArea).toHaveTextContent('analyse');
    expect(remainingArea).not.toHaveTextContent('evaluate');
    expect(screen.queryByText('一轮记得')).not.toBeInTheDocument();
    expect(screen.queryByText('二轮记得')).not.toBeInTheDocument();
    expect(screen.queryByText('下次再背')).not.toBeInTheDocument();
  });

  it('lets a forgotten review word be deferred after showing the answer', async () => {
    const track = vi.mocked(analytics.track);
    const today = getTodayLocalDate();
    const tomorrow = getTomorrowLocalDate(today);
    saveRetestItems([
      reviewItem({
        wordId: 'cet4-v1:word-cancel',
        membershipId: 'cet4-v1:word-cancel',
        lexiconWordId: 'word-cancel',
        entryId: 'entry-cancel-a',
        bookId: 'cet4-v1',
        english: 'analyse',
        chinese: '分析',
        dueAt: today,
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/retest']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '我不记得' }));

    expect(screen.getByText('分析')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '下次再背' }));

    expect(loadRetestItems()[0]).toMatchObject({
      wordId: 'cet4-v1:word-cancel',
      risk: 'deferred',
      dueAt: tomorrow,
    });
    expect(track).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'review_answered',
        membershipId: 'cet4-v1:word-cancel',
        wordId: 'word-cancel',
        entryId: 'entry-cancel-a',
        bookId: 'cet4-v1',
        payload: expect.objectContaining({
          answer: 'forgotten',
          attemptIndex: 1,
          isFirstAttempt: true,
          scheduledDueAt: today,
          actualReviewedAt: today,
          overdueDays: 0,
          reviewStage: 'D1',
        }),
      }),
    );
    await waitFor(() => {
      expect(track).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'review_session_completed',
          metrics: expect.objectContaining({
            'button.retest.forgotten': 1,
            'button.retest.later': 1,
          }),
        }),
      );
    });
  });

  it('advances a due review word when first remembered', () => {
    const today = getTodayLocalDate();
    saveRetestItems([
      reviewItem({
        wordId: 'review-analyse',
        english: 'analyse',
        chinese: '分析',
        stageIndex: 0,
        dueAt: today,
        risk: 'normal',
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/retest']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '我记得' }));

    expect(loadRetestItems()[0]).toMatchObject({
      wordId: 'review-analyse',
      stageIndex: 1,
      dueAt: addDaysLocal(today, 2),
      risk: 'normal',
      lastFirstAttemptResult: 'remembered',
    });
  });

  it('requeues a forgotten review word without advancing its fixed stage', () => {
    const today = getTodayLocalDate();
    const tomorrow = getTomorrowLocalDate(today);
    saveRetestItems([
      reviewItem({
        wordId: 'review-analyse',
        english: 'analyse',
        chinese: '分析',
        stageIndex: 1,
        dueAt: today,
        risk: 'normal',
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/retest']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '我不记得' }));

    expect(screen.getByText('分析')).toBeInTheDocument();
    expect(loadRetestItems()[0]).toMatchObject({
      stageIndex: 1,
      dueAt: tomorrow,
      risk: 'forgotten',
      lastFirstAttemptResult: 'forgotten',
      lapseCount: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: '继续本轮' }));
    fireEvent.click(screen.getByRole('button', { name: '我记得' }));

    expect(loadRetestItems()[0]).toMatchObject({
      stageIndex: 1,
      dueAt: tomorrow,
      risk: 'forgotten',
    });
  });

  it('defers a forgotten review word to tomorrow', () => {
    const today = getTodayLocalDate();
    saveRetestItems([
      reviewItem({
        wordId: 'review-analyse',
        english: 'analyse',
        chinese: '分析',
        stageIndex: 1,
        dueAt: today,
        risk: 'normal',
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/retest']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '我不记得' }));
    fireEvent.click(screen.getByRole('button', { name: '下次再背' }));

    expect(loadRetestItems()[0]).toMatchObject({
      stageIndex: 1,
      dueAt: getTomorrowLocalDate(today),
      risk: 'deferred',
    });
  });
});
