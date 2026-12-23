import type { AdminProviders } from '@cvf/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import * as api from '../../lib/api/admin';
import { AdminShell } from './admin-shell';
import { ApiClientError, detail } from '../../lib/api/errors';
import { LoginForm } from './login-form';
import { Overview } from './overview';
import { PromptsEditor } from './prompts-editor';
import { ProvidersForm } from './providers-form';

vi.mock('../../lib/api/admin', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  getStats: vi.fn(),
  getCalls: vi.fn(),
  getProviders: vi.fn(),
  saveProviders: vi.fn(),
  getPrompts: vi.fn(),
  savePrompt: vi.fn(),
  activatePrompt: vi.fn(),
}));

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/admin' }));

beforeEach(() => void vi.resetAllMocks());

const providers: AdminProviders = {
  providers: [
    { provider: 'groq', enabled: true, priority: 1, model: 'openai/gpt-oss-120b' },
    { provider: 'cloudflare', enabled: true, priority: 2, model: '@cf/openai/gpt-oss-120b' },
    { provider: 'gemini', enabled: false, priority: 3, model: 'gemini-3.8-flash' },
  ],
  models: {
    groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
    cloudflare: ['@cf/openai/gpt-oss-120b'],
    gemini: ['gemini-3.8-flash'],
  },
};

const emptyStats = { providers: [], fallbackRequests: 0 };
const version = (n: number, active: boolean, body = `body ${n}`) => ({
  version: n,
  body,
  active,
  createdAt: '2026-12-22T01:00:00.000Z',
});

describe('sign in', () => {
  const submit = async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText('Email'), 'admin@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
  };

  it('says that the email or password is wrong, and stays', async () => {
    vi.mocked(api.login).mockRejectedValue(new ApiClientError(detail('BAD_CREDENTIALS')));
    await submit();
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong email or password.');
    expect(router.replace).not.toHaveBeenCalled();
  });

  // Before the scripts have run, the browser would send the form itself: by GET that puts the password in the URL.
  it('cannot be sent by the browser before the page is ready', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(<LoginForm />);
    expect(page.querySelector('form')!.getAttribute('method')).toBe('post');
    expect(page.querySelector('button')!.disabled).toBe(true);
  });

  it('says how long to wait after too many attempts', async () => {
    vi.mocked(api.login).mockRejectedValue(new ApiClientError({ ...detail('RATE_LIMITED'), retryAfterSeconds: 900 }));
    await submit();
    expect((await screen.findByRole('alert')).textContent).toContain('Try again in 15 minutes.');
  });

  it('goes to the overview after signing in', async () => {
    vi.mocked(api.login).mockResolvedValue();
    await submit();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin'));
    expect(api.login).toHaveBeenCalledWith({ email: 'admin@example.com', password: 'secret' });
  });
});

describe('signing out', () => {
  const signOut = async () => {
    render(<AdminShell>page</AdminShell>);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  };

  it('leaves for the sign-in page', async () => {
    vi.mocked(api.logout).mockResolvedValue();
    await signOut();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/login'));
  });

  it('leaves too when the session had already ended', async () => {
    vi.mocked(api.logout).mockRejectedValue(new ApiClientError(detail('UNAUTHORIZED')));
    await signOut();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/login'));
  });

  it('stays and says so when the session could not be ended', async () => {
    vi.mocked(api.logout).mockRejectedValue(new ApiClientError(detail('STREAM_INTERRUPTED')));
    await signOut();
    expect((await screen.findByRole('alert')).textContent).toContain('You are still signed in.');
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('a session that has ended', () => {
  it.each([
    ['overview', () => <Overview />],
    ['providers', () => <ProvidersForm />],
    ['prompts', () => <PromptsEditor />],
  ])('sends the %s page back to sign in', async (_, page) => {
    const refused = new ApiClientError(detail('UNAUTHORIZED'));
    for (const call of [api.getStats, api.getCalls, api.getProviders, api.getPrompts]) {
      vi.mocked(call).mockRejectedValue(refused);
    }
    render(page());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/login'));
  });
});

describe('overview', () => {
  it('says when there are no calls yet', async () => {
    vi.mocked(api.getStats).mockResolvedValue(emptyStats);
    vi.mocked(api.getCalls).mockResolvedValue({ calls: [] });
    render(<Overview />);
    expect(await screen.findByText('No AI calls yet.')).toBeTruthy();
  });

  it('shows each service and the recent calls', async () => {
    vi.mocked(api.getStats).mockResolvedValue({
      fallbackRequests: 2,
      providers: [
        {
          provider: 'groq',
          calls: 7,
          outcomes: { ok: 4, server_error: 2, timeout: 1 },
          p50Ms: 250,
          p95Ms: 385,
          inputTokens: 30,
          cachedTokens: 15,
          outputTokens: 60,
          remainingToday: 7,
        },
        {
          provider: 'gemini',
          calls: 0,
          outcomes: {},
          p50Ms: null,
          p95Ms: null,
          inputTokens: 0,
          cachedTokens: 0,
          outputTokens: 0,
          remainingToday: null,
        },
      ],
    });
    vi.mocked(api.getCalls).mockResolvedValue({
      calls: [
        {
          createdAt: '2026-12-22T01:02:03.000Z',
          requestId: 'r1',
          kind: 'review',
          provider: 'groq',
          model: 'm',
          attempt: 2,
          outcome: 'rate_limited',
          httpStatus: 429,
          latencyMs: 812,
          ttftMs: null,
          inputTokens: null,
          cachedTokens: null,
          outputTokens: null,
        },
      ],
    });
    render(<Overview />);
    const services = await screen.findByRole('table', { name: 'Last 24 hours' });
    const row = (name: string) =>
      within(within(services).getByRole('row', { name: new RegExp(name) }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent);
    expect(row('Groq')).toEqual([
      '7',
      'server_error 2 (29%), timeout 1 (14%)',
      '250 ms',
      '385 ms',
      '30 (15 cached)',
      '60',
      '7',
    ]);
    expect(row('Gemini')).toEqual(['0', 'none', '-', '-', '0 (0 cached)', '0', 'unlimited']);
    expect(screen.getByText('Requests that needed a second service: 2')).toBeTruthy();
    const calls = screen.getByRole('table', { name: 'Recent calls' });
    expect(within(calls).getByRole('row', { name: /rate_limited/ }).textContent).toContain('429');
  });
});

describe('providers', () => {
  const open = async () => {
    vi.mocked(api.getProviders).mockResolvedValue(providers);
    const user = userEvent.setup();
    render(<ProvidersForm />);
    await screen.findByRole('group', { name: 'Groq' });
    return user;
  };
  const gemini = () => within(screen.getByRole('group', { name: 'Google Gemini' }));

  it('warns before saving that enabling Gemini changes the privacy notice', async () => {
    const user = await open();
    expect(screen.queryByRole('status')).toBeNull();
    await user.click(gemini().getByRole('checkbox', { name: 'In use' }));
    expect(screen.getByRole('status').textContent).toContain('Visitors have to accept the new list');
    expect(api.saveProviders).not.toHaveBeenCalled();
  });

  it('saves the order, the models and what is on', async () => {
    const user = await open();
    vi.mocked(api.saveProviders).mockResolvedValue(providers);
    await user.click(
      within(screen.getByRole('group', { name: 'Cloudflare Workers AI' })).getByRole('button', { name: 'Move up' }),
    );
    await user.selectOptions(
      within(screen.getByRole('group', { name: 'Groq' })).getByRole('combobox', { name: 'Model' }),
      'openai/gpt-oss-20b',
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(api.saveProviders).toHaveBeenCalledWith({
      providers: [
        { provider: 'cloudflare', enabled: true, priority: 1, model: '@cf/openai/gpt-oss-120b' },
        { provider: 'groq', enabled: true, priority: 2, model: 'openai/gpt-oss-20b' },
        { provider: 'gemini', enabled: false, priority: 3, model: 'gemini-3.8-flash' },
      ],
    });
    expect(await screen.findByText('Saved.')).toBeTruthy();
  });

  it('keeps the focus on the button that moved a service, also at the end of the list', async () => {
    const user = await open();
    const down = () => within(screen.getByRole('group', { name: 'Groq' })).getByRole('button', { name: 'Move down' });
    down().focus();
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(down());
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(down());
    expect(down().getAttribute('aria-disabled')).toBe('true');
    // At the end already: pressing it again moves nothing.
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('group').map((g) => g.querySelector('legend')!.textContent)).toEqual([
      'Cloudflare Workers AI',
      'Google Gemini',
      'Groq',
    ]);
  });

  it('will not save with every service off', async () => {
    const user = await open();
    for (const name of ['Groq', 'Cloudflare Workers AI']) {
      await user.click(within(screen.getByRole('group', { name })).getByRole('checkbox', { name: 'In use' }));
    }
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' }).disabled).toBe(true);
    expect(screen.getByText('Keep at least one service in use.')).toBeTruthy();
  });
});

describe('prompts', () => {
  const open = async () => {
    vi.mocked(api.getPrompts).mockResolvedValue({ versions: [version(2, false), version(1, true)] });
    const user = userEvent.setup();
    render(<PromptsEditor />);
    await screen.findByText('Version 2');
    return user;
  };
  const editor = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Prompt' });

  it('marks the active version and starts the editor with it', async () => {
    await open();
    const items = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items[0]).not.toContain('Active');
    expect(items[1]).toContain('Active');
    expect(editor().value).toBe('body 1');
  });

  it('lists the rules that failed and keeps the text', async () => {
    const user = await open();
    const details = ['The prompt must contain {{CANARY}}.', 'The review prompt must mention JSON.'];
    vi.mocked(api.savePrompt).mockRejectedValue(new ApiClientError({ ...detail('VALIDATION_FAILED'), details }));
    await user.clear(editor());
    await user.type(editor(), 'My new prompt');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));
    const alert = await screen.findByRole('alert');
    for (const rule of details) expect(alert.textContent).toContain(rule);
    expect(editor().value).toBe('My new prompt');
  });

  it('keeps unsaved text while the other kind is looked at', async () => {
    const user = await open();
    await user.clear(editor());
    await user.type(editor(), 'half written');
    vi.mocked(api.getPrompts).mockResolvedValue({ versions: [version(1, true, 'chat body')] });
    await user.click(screen.getByRole('button', { name: 'Chat' }));
    await waitFor(() => expect(editor().value).toBe('chat body'));
    vi.mocked(api.getPrompts).mockResolvedValue({ versions: [version(1, true)] });
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await waitFor(() => expect(editor().value).toBe('half written'));
  });

  it('keeps the text when the session ended before it was saved', async () => {
    const user = await open();
    vi.mocked(api.savePrompt).mockRejectedValue(new ApiClientError(detail('UNAUTHORIZED')));
    await user.type(editor(), ' and more');
    await user.click(screen.getByRole('button', { name: 'Save as new version' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Your session has ended.');
    expect(screen.getByRole('link', { name: 'Sign in in a new tab' }).getAttribute('target')).toBe('_blank');
    expect(editor().value).toBe('body 1 and more');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('says on the chat tab that a long prompt leaves less room', async () => {
    const user = await open();
    expect(screen.queryByText(/less room/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Chat' }));
    expect(
      await screen.findByText('A longer chat prompt leaves less room for earlier questions and answers.'),
    ).toBeTruthy();
  });

  it('activates a version', async () => {
    const user = await open();
    vi.mocked(api.activatePrompt).mockResolvedValue({ versions: [version(2, true), version(1, false)] });
    await user.click(screen.getByRole('button', { name: 'Activate version 2' }));
    expect(api.activatePrompt).toHaveBeenCalledWith('review', 2);
    expect(await screen.findByRole('button', { name: 'Activate version 1' })).toBeTruthy();
  });

  it('loads the other kind of prompt', async () => {
    const user = await open();
    vi.mocked(api.getPrompts).mockResolvedValue({ versions: [version(1, true, 'chat body')] });
    await user.click(screen.getByRole('button', { name: 'Chat' }));
    expect(api.getPrompts).toHaveBeenLastCalledWith('chat');
    await waitFor(() => expect(editor().value).toBe('chat body'));
  });
});
