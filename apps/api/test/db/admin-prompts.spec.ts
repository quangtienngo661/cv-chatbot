import { PROMPT_SOURCE, type PromptSource } from '../../src/prompts/prompt-source.js';
import { REVIEW_V1 } from '../../src/prompts/seed/review.v1.js';
import { ADMIN_ENV, admin } from '../admin.helpers.js';
import { captureLogs, startApp } from '../helpers.js';
import { startDatabase, type TestDatabase } from './database.spec-helper.js';

let database: TestDatabase;
let app: Awaited<ReturnType<typeof startApp>>;
let logs: ReturnType<typeof captureLogs>;

beforeAll(async () => {
  logs = captureLogs();
  database = await startDatabase();
  database.prisma('migrate', 'deploy');
  database.prisma('db', 'seed');
  app = await startApp({ env: { ...ADMIN_ENV, DATABASE_URL: database.url } });
});

afterAll(async () => {
  await app?.close();
  await database?.stop();
  logs.restore();
});

type Version = { version: number; body: string; active: boolean };
const versionsOf = (res: { body: unknown }) => (res.body as { versions: Version[] }).versions;
const summary = (versions: Version[]) => versions.map((v) => [v.version, v.active]);
const second = `${REVIEW_V1}\nSecond.`;
const activate = (version: number) => admin(app).post(`/admin/prompts/review/${version}/activate`);
const inUse = async () => (await app.get<PromptSource>(PROMPT_SOURCE).getActive('review')).body;

it('saves a new version each time, and keeps the active one', async () => {
  expect(await inUse()).toBe(REVIEW_V1);
  await admin(app).post('/admin/prompts/review').send({ body: second });
  const res = await admin(app)
    .post('/admin/prompts/review')
    .send({ body: `${REVIEW_V1}\nThird.` });
  expect(res.status).toBe(200);
  expect(summary(versionsOf(res))).toEqual([
    [3, false],
    [2, false],
    [1, true],
  ]);
  expect(await inUse()).toBe(REVIEW_V1);
});

it('puts an activated version into use at once, and can go back', async () => {
  expect(summary(versionsOf(await activate(2)))).toEqual([
    [3, false],
    [2, true],
    [1, false],
  ]);
  // Inside the 10 s the prompt is cached for: activating cleared the cache.
  expect(await inUse()).toBe(second);
  expect((await activate(1)).status).toBe(200);
  expect(await inUse()).toBe(REVIEW_V1);
});

it('answers 404 for a version that does not exist, and changes nothing', async () => {
  const res = await activate(9);
  expect([res.status, (res.body as { error: { code: string } }).error.code]).toEqual([404, 'NOT_FOUND']);
  expect(summary(versionsOf(await admin(app).get('/admin/prompts/review'))).filter(([, active]) => active)).toEqual([
    [1, true],
  ]);
});

it('leaves exactly one active version after two activations at the same moment', async () => {
  for (let round = 0; round < 5; round++) {
    const [a, b] = await Promise.all([activate(2), activate(3)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const active = versionsOf(await admin(app).get('/admin/prompts/review')).filter((v) => v.active);
    expect(active).toHaveLength(1);
  }
});

it('keeps the two kinds apart', async () => {
  const res = await admin(app).get('/admin/prompts/chat');
  expect(summary(versionsOf(res))).toEqual([[1, true]]);
});
