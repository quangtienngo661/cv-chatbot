import { activatePrompt, login, saveProviders } from './admin';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const answer = (response: Response) => {
  const fetchStub = vi.fn<typeof fetch>(async () => response);
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
};

afterEach(() => void vi.unstubAllGlobals());

describe('the admin API client', () => {
  it('signs in, where the answer has no body', async () => {
    const fetchStub = answer(new Response(null, { status: 204 }));
    await login({ email: 'a@b.c', password: 'p' });
    expect(fetchStub).toHaveBeenCalledWith('/api/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.c', password: 'p' }),
    });
  });

  it('passes on what the API said was wrong', async () => {
    const error = { code: 'VALIDATION_FAILED', message: 'm', retryable: false, details: ['rule'] };
    answer(json(400, { error }));
    await expect(saveProviders({ providers: [] })).rejects.toMatchObject({ body: error });
  });

  it('activates one version of one kind', async () => {
    const fetchStub = answer(json(200, { versions: [] }));
    await expect(activatePrompt('chat', 3)).resolves.toEqual({ versions: [] });
    expect(fetchStub).toHaveBeenCalledWith('/api/admin/prompts/chat/3/activate', { method: 'POST' });
  });
});
