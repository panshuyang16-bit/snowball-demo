import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { App } from './App';
import { saveRetestItems } from './core/retest';

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('shows onboarding once before revealing the group list', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('先认识一个新词')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '开始体验' }));

    expect(screen.getByText('选择词汇入口')).toBeInTheDocument();
    expect(screen.getByText('初中词汇')).toBeInTheDocument();
    expect(screen.getByText('雅思词汇')).toBeInTheDocument();
  });

  it('opens the junior vocabulary entrance with unit-based groups from the spreadsheet', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/?level=junior']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByText('选择初中词汇词组')).toBeInTheDocument();
    expect(screen.getAllByText('Animal Friends')[0]).toBeInTheDocument();
    expect(screen.getByText('Unit 1 · 1/3')).toBeInTheDocument();
  });

  it('shows strategy switcher links on the home page', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /基础版/ })).toHaveAttribute(
      'href',
      '/?strategy=baseline',
    );
    expect(screen.getByRole('link', { name: /反向平衡版/ })).toHaveAttribute(
      'href',
      '/?strategy=reverse-balance',
    );
    expect(screen.getByRole('link', { name: /滑动窗口版/ })).toHaveAttribute(
      'href',
      '/?strategy=sliding-window',
    );
    expect(screen.getByRole('link', { name: /间隔队列版/ })).toHaveAttribute(
      'href',
      '/?strategy=spaced-queue',
    );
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

    expect(screen.getByText('你有 1 个词待复测')).toBeInTheDocument();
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

    expect(screen.getByText('从第一个词开始，轻轻带一遍')).toBeInTheDocument();
    expect(screen.getByText('本轮顺序')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '继续' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '跳过' })).not.toBeInTheDocument();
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
      fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    }
    fireEvent.click(screen.getByRole('button', { name: '开始下一组' }));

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

    fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));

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

  it('lets a student skip and restore a recall word from the skipped top bar', () => {
    localStorage.setItem('snowball-words:onboarding-seen', 'true');
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={['/train?strategy=baseline&group=unit-1-a']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '朗读 3 遍后继续' }));
    fireEvent.click(screen.getByRole('button', { name: '跳过当前词' }));

    expect(screen.getByLabelText('本轮已跳过')).toBeInTheDocument();
    expect(screen.getByText('analyse 分析')).toHaveClass('skipped-word-chip');

    fireEvent.click(screen.getByRole('button', { name: '恢复 analyse' }));

    expect(screen.queryByLabelText('本轮已跳过')).not.toBeInTheDocument();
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
      fireEvent.click(screen.getByRole('button', { name: '跳过' }));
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
      fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    }

    fireEvent.click(screen.getByRole('button', { name: '我不记得' }));

    expect(screen.getByText('分析')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '继续抽查' })).toBeInTheDocument();
  });

  it('explains that forgotten retest words stay available next time', () => {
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
      <MemoryRouter initialEntries={['/retest']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '我不记得，下次再来' }));

    expect(screen.getByText('1 个词会留到下次继续复测。')).toBeInTheDocument();
  });
});
