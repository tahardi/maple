import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { JiraClient } from './JiraClient';

const fixtures = resolve(import.meta.dirname, '../../../test/fixtures/jira');
const creds = { site: 'https://example.atlassian.net', email: 'me@example.com', token: 'secret' };

function fixture(name: string): string {
  return readFileSync(join(fixtures, name), 'utf8');
}

function fakeFetch(routes: Record<string, string>): typeof fetch {
  return vi.fn<typeof fetch>((input) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const body = new Map(Object.entries(routes)).get(url.pathname);
    if (body === undefined) {
      return Promise.resolve(new Response('not found', { status: 404 }));
    }
    return Promise.resolve(new Response(body, { status: 200 }));
  });
}

function urlOf(input: string | URL | Request | undefined): string {
  return input instanceof Request ? input.url : String(input);
}

function moveFetch(status: (path: string) => number): typeof fetch {
  return vi.fn<typeof fetch>((input) => {
    const path = new URL(urlOf(input)).pathname;
    if (path === '/rest/api/3/myself') {
      return Promise.resolve(new Response(fixture('myself.json'), { status: 200 }));
    }
    return Promise.resolve(new Response(null, { status: status(path) }));
  });
}

function transitionsFetch(
  transitions: { id: string; to: { name: string } }[],
  status: (path: string) => number = () => 204,
): typeof fetch {
  return vi.fn<typeof fetch>((input, init) =>
    Promise.resolve(
      init?.method === 'POST'
        ? new Response(null, { status: status(urlOf(input)) })
        : new Response(JSON.stringify({ transitions })),
    ),
  );
}

const activeRoutes = {
  '/rest/agile/1.0/board/7/sprint': fixture('board-sprint-active.json'),
  '/rest/api/3/search/jql': fixture('sprint-issues.json'),
  '/rest/agile/1.0/board/7/epic': fixture('board-epics.json'),
};

const backlogRoutes = {
  '/rest/api/3/search/jql': fixture('backlog-issues.json'),
  '/rest/agile/1.0/board/7/epic': fixture('board-epics.json'),
};

describe('JiraClient', () => {
  test('getCard rejects when Jira does not answer in time', async () => {
    // given
    const fetchFn = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener('abort', () => {
            reject(signal.reason instanceof Error ? signal.reason : new Error('aborting fetch'));
          });
        }),
    );
    const client = new JiraClient(creds, fetchFn, { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, 20);
    // when
    const result = client.getCard('HALO-1');
    // then
    await expect(result).rejects.toThrow('fetching card: timing out after 20ms');
  });

  test('activeSprint returns the sprint and its cards', async () => {
    // given
    const client = new JiraClient(creds, fakeFetch(activeRoutes));
    // when
    const got = await client.activeSprint(7);
    // then
    expect(got?.id).toBe(6);
    expect(got?.name).toBe('HALO Sprint 1');
    expect(got?.startDate).toBe('2026-10-12T13:00:00.000Z');
    expect(got?.endDate).toBe('2026-10-26T21:00:00.000Z');
    expect(
      got?.cards.map(({ key, status, points, labels, blockedBy, url, assignee }) => ({
        key,
        status,
        points,
        labels,
        blockedBy,
        url,
        assignee,
      })),
    ).toEqual([
      {
        key: 'HALO-11',
        status: 'Done',
        points: 3,
        labels: [],
        blockedBy: [],
        url: `${creds.site}/browse/HALO-11`,
        assignee: { accountId: '5f1a2b3c4d5e6f0011223344', name: 'Taylor Hardin' },
      },
      {
        key: 'HALO-19',
        status: 'To Do',
        points: 5,
        labels: ['parallelizable'],
        blockedBy: [
          { key: 'HALO-12', status: 'Done' },
          { key: 'HALO-18', status: 'In Review' },
        ],
        url: `${creds.site}/browse/HALO-19`,
        assignee: null,
      },
      {
        key: 'HALO-13',
        status: 'To Do',
        points: null,
        labels: ['needs-taylor', 'parallelizable'],
        blockedBy: [],
        url: `${creds.site}/browse/HALO-13`,
        assignee: null,
      },
    ]);
    expect(got?.cards[0]?.summary).toBe('Repo Bootstrap');
    expect(got?.cards[0]?.descriptionMd).toContain('**Plan:** Obsidian vault `Projects/Halo/Implementation Plan.md`');
  });

  test('activeSprint follows nextPageToken until the last page', async () => {
    // given
    const all = JSON.parse(fixture('sprint-issues.json')) as { issues: unknown[] };
    const pages = [
      { issues: all.issues.slice(0, 2), nextPageToken: 'page2' },
      { issues: all.issues.slice(2), isLast: true },
    ];
    const fetchFn = vi.fn<typeof fetch>((input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      const body = url.pathname.endsWith('/sprint')
        ? fixture('board-sprint-active.json')
        : JSON.stringify(url.searchParams.get('nextPageToken') === 'page2' ? pages[1] : pages[0]);
      return Promise.resolve(new Response(body, { status: 200 }));
    });
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = await client.activeSprint(7);
    // then
    expect(got?.cards.map((c) => c.key)).toEqual(['HALO-11', 'HALO-19', 'HALO-13']);
  });

  test("activeSprint attaches each card's epic with its board color", async () => {
    // given
    const client = new JiraClient(
      creds,
      fakeFetch({ ...activeRoutes, '/rest/api/3/search/jql': fixture('backlog-issues.json') }),
    );
    // when
    const got = await client.activeSprint(7);
    // then
    const search = { key: 'HALO-2', summary: 'Search', color: 'purple' };
    expect(got?.cards.map((c) => ({ key: c.key, epic: c.epic }))).toEqual([
      { key: 'HALO-19', epic: null },
      { key: 'HALO-11', epic: search },
      { key: 'HALO-13', epic: search },
    ]);
  });

  test('activeSprint follows startAt until the last epic page', async () => {
    // given
    const all = JSON.parse(fixture('board-epics.json')) as { values: unknown[] };
    const pages = [
      { startAt: 0, isLast: false, values: all.values.slice(0, 1) },
      { startAt: 1, isLast: true, values: all.values.slice(1) },
    ];
    const fetchFn = vi.fn<typeof fetch>((input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.pathname.endsWith('/epic')) {
        return Promise.resolve(
          new Response(JSON.stringify(url.searchParams.get('startAt') === '1' ? pages[1] : pages[0])),
        );
      }
      const body = url.pathname.endsWith('/sprint')
        ? fixture('board-sprint-active.json')
        : fixture('backlog-issues.json');
      return Promise.resolve(new Response(body));
    });
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = await client.activeSprint(7);
    // then
    expect(got?.cards.find((c) => c.key === 'HALO-11')?.epic?.color).toBe('purple');
  });

  test.each([
    {
      name: 'gives each epic its own color',
      edit: (epics: { key: string; issueColor?: { key: string } }[]) => {
        epics[0].issueColor = { key: 'green' };
        epics[1].issueColor = { key: 'blue' };
      },
      want: 'blue',
    },
    {
      name: 'keeps other colors when one epic has none',
      edit: (epics: { key: string; issueColor?: { key: string } }[]) => {
        delete epics[0].issueColor;
      },
      want: 'purple',
    },
  ])('activeSprint $name', async ({ edit, want }) => {
    // given
    const epics = JSON.parse(fixture('board-epics.json')) as {
      values: { key: string; issueColor?: { key: string } }[];
    };
    edit(epics.values);
    const client = new JiraClient(
      creds,
      fakeFetch({
        ...activeRoutes,
        '/rest/api/3/search/jql': fixture('backlog-issues.json'),
        '/rest/agile/1.0/board/7/epic': JSON.stringify(epics),
      }),
    );
    // when
    const got = await client.activeSprint(7);
    // then
    expect(got?.cards.find((c) => c.key === 'HALO-11')?.epic?.color).toBe(want);
  });

  test.each([
    {
      name: 'stops on an empty page that is not marked last',
      pages: new Map([['0', { startAt: 0, isLast: false, values: [] }]]),
      want: null,
    },
    {
      name: 'advances past epics repeated across pages',
      pages: new Map([
        ['0', { startAt: 0, isLast: false, values: [{ key: 'HALO-1', issueColor: { key: 'green' } }] }],
        ['1', { startAt: 1, isLast: false, values: [{ key: 'HALO-1', issueColor: { key: 'green' } }] }],
        ['2', { startAt: 2, isLast: true, values: [{ key: 'HALO-2', issueColor: { key: 'purple' } }] }],
      ]),
      want: 'purple',
    },
  ])('activeSprint $name when paging epics', async ({ pages, want }) => {
    // given
    let epicCalls = 0;
    const fetchFn = vi.fn<typeof fetch>((input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.pathname.endsWith('/epic')) {
        epicCalls += 1;
        const page = pages.get(url.searchParams.get('startAt') ?? '');
        if (epicCalls > pages.size || page === undefined) {
          return Promise.resolve(new Response('', { status: 500 }));
        }
        return Promise.resolve(new Response(JSON.stringify(page)));
      }
      const body = url.pathname.endsWith('/sprint')
        ? fixture('board-sprint-active.json')
        : fixture('backlog-issues.json');
      return Promise.resolve(new Response(body));
    });
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const client = new JiraClient(creds, fetchFn, logger);
    // when
    const got = await client.activeSprint(7);
    // then
    expect(got?.cards.find((c) => c.key === 'HALO-11')?.epic?.color).toBe(want);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test('activeSprint keeps the epic name without color and warns when the epic fetch fails', async () => {
    // given
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const client = new JiraClient(
      creds,
      fakeFetch({
        '/rest/agile/1.0/board/7/sprint': fixture('board-sprint-active.json'),
        '/rest/api/3/search/jql': fixture('backlog-issues.json'),
      }),
      logger,
    );
    // when
    const got = await client.activeSprint(7);
    // then
    expect(got?.cards.find((c) => c.key === 'HALO-11')?.epic).toEqual({
      key: 'HALO-2',
      summary: 'Search',
      color: null,
    });
    expect(logger.warn).toHaveBeenCalledWith('jira', 'failed', {
      operation: 'epicColors',
      boardId: 7,
      error: 'fetching epics: Jira returned 404',
    });
  });

  test('activeSprint returns null when no sprint is active', async () => {
    // given
    const client = new JiraClient(creds, fakeFetch({ '/rest/agile/1.0/board/7/sprint': fixture('sprint-none.json') }));
    // when
    const got = await client.activeSprint(7);
    // then
    expect(got).toBeNull();
  });

  test('backlog groups unfinished cards outside open sprints by epic', async () => {
    // given
    const client = new JiraClient(creds, fakeFetch(backlogRoutes));
    // when
    const got = await client.backlog('HALO', 7);
    // then
    expect(got.map((g) => ({ epic: g.epic, cards: g.cards.map((c) => c.key) }))).toEqual([
      { epic: { key: 'HALO-2', summary: 'Search', color: 'purple' }, cards: ['HALO-11', 'HALO-13'] },
      { epic: null, cards: ['HALO-19'] },
    ]);
  });

  test('backlog asks for cards outside open sprints that are not done or epics', async () => {
    // given
    const fetchFn = fakeFetch(backlogRoutes);
    const client = new JiraClient(creds, fetchFn);
    // when
    await client.backlog('HALO', 7);
    // then
    const url = vi
      .mocked(fetchFn)
      .mock.calls.map(([input]) => new URL(input instanceof Request ? input.url : input.toString()))
      .find((u) => u.pathname === '/rest/api/3/search/jql');
    expect(url?.searchParams.get('jql')).toBe(
      'project = HALO AND (sprint is EMPTY OR sprint not in openSprints()) AND statusCategory != Done ' +
        'AND issuetype != Epic ORDER BY Rank',
    );
    expect(url?.searchParams.get('fields')?.split(',')).toContain('parent');
  });

  test('getCard returns the card with its blockers', async () => {
    // given
    const client = new JiraClient(creds, fakeFetch({ '/rest/api/3/issue/HALO-19': fixture('issue.json') }));
    // when
    const got = await client.getCard('HALO-19');
    // then
    expect(got.key).toBe('HALO-19');
    expect(got.summary).toBe('Summary Extractor');
    expect(got.blockedBy.map((b) => b.key)).toEqual(['HALO-12', 'HALO-18']);
    expect(got.descriptionMd).toContain('**Plan:** Obsidian vault `Projects/Halo/Implementation Plan.md`');
    expect(got.assignee).toEqual({ accountId: '6a7b8c9d0e1f002233445566', name: 'Alex Rivera' });
  });

  test('assignableUsers returns active people sorted by name', async () => {
    // given
    const fetchFn = fakeFetch({ '/rest/api/3/user/assignable/search': fixture('assignable-users.json') });
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = await client.assignableUsers('DIG');
    // then
    expect(got).toEqual([
      { accountId: '5f1a2b3c4d5e6f0011223344', name: 'Avery Hardin' },
      { accountId: '6a7b8c9d0e1f002233445566', name: 'Blake Moreno' },
    ]);
    const url = new URL(urlOf(vi.mocked(fetchFn).mock.calls[0]?.[0]));
    expect(`${url.pathname}${url.search}`).toBe('/rest/api/3/user/assignable/search?project=DIG&maxResults=1000');
  });

  test('assignableUsers rejects naming the people fetch when Jira fails', async () => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 500 })));
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = client.assignableUsers('DIG');
    // then
    await expect(got).rejects.toThrow(/^fetching project people: Jira returned 500/);
  });

  test('moveToSprint posts the keys to the sprint', async () => {
    // given
    const fetchFn = moveFetch(() => 204);
    const client = new JiraClient(creds, fetchFn);
    // when
    await client.moveToSprint(6, ['HALO-20', 'HALO-21']);
    // then
    const [input, init] =
      vi.mocked(fetchFn).mock.calls.find(([url]) => urlOf(url).endsWith('/rest/agile/1.0/sprint/6/issue')) ?? [];
    const headers = new Headers(init?.headers);
    expect(input).toBe(`${creds.site}/rest/agile/1.0/sprint/6/issue`);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"issues":["HALO-20","HALO-21"]}');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Authorization')).toBe(`Basic ${Buffer.from('me@example.com:secret').toString('base64')}`);
  });

  test('deleteCards deletes each card in turn', async () => {
    // given
    const fetchFn = moveFetch(() => 204);
    const client = new JiraClient(creds, fetchFn);
    // when
    await client.deleteCards(['HALO-20', 'HALO-21']);
    // then
    const calls = vi.mocked(fetchFn).mock.calls.map(([url, init]) => ({ url: urlOf(url), method: init?.method }));
    expect(calls).toEqual([
      { url: `${creds.site}/rest/api/3/issue/HALO-20`, method: 'DELETE' },
      { url: `${creds.site}/rest/api/3/issue/HALO-21`, method: 'DELETE' },
    ]);
  });

  test('deleteCards stops at the first failure and names the card', async () => {
    // given
    const fetchFn = moveFetch((path) => (path.endsWith('HALO-20') ? 403 : 204));
    const client = new JiraClient(creds, fetchFn);
    // when
    const result = client.deleteCards(['HALO-20', 'HALO-21']);
    // then
    await expect(result).rejects.toThrow('deleting HALO-20: Jira returned 403');
    expect(vi.mocked(fetchFn).mock.calls).toHaveLength(1);
  });

  test('deleteCards logs each card it deleted before a failure', async () => {
    // given
    const fetchFn = moveFetch((path) => (path.endsWith('HALO-21') ? 403 : 204));
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const client = new JiraClient(creds, fetchFn, logger);
    // when
    const result = client.deleteCards(['HALO-20', 'HALO-21']);
    // then
    await expect(result).rejects.toThrow('deleting HALO-21: Jira returned 403');
    expect(logger.info.mock.calls).toEqual([['jira', 'deleted', { key: 'HALO-20' }]]);
  });

  test('moveToDone takes each card through its Done transition', async () => {
    // given
    const fetchFn = transitionsFetch([
      { id: '11', to: { name: 'In Progress' } },
      { id: '41', to: { name: 'Done' } },
    ]);
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const client = new JiraClient(creds, fetchFn, logger);
    // when
    await client.moveToDone(['HALO-20', 'HALO-21']);
    // then
    const posts = vi
      .mocked(fetchFn)
      .mock.calls.filter(([, init]) => init?.method === 'POST')
      .map(([url, init]) => ({ url: urlOf(url), body: init?.body }));
    expect(posts).toEqual([
      { url: `${creds.site}/rest/api/3/issue/HALO-20/transitions`, body: '{"transition":{"id":"41"}}' },
      { url: `${creds.site}/rest/api/3/issue/HALO-21/transitions`, body: '{"transition":{"id":"41"}}' },
    ]);
    expect(logger.info.mock.calls).toEqual([
      ['jira', 'moved to Done', { key: 'HALO-20' }],
      ['jira', 'moved to Done', { key: 'HALO-21' }],
    ]);
  });

  test('moveToDone stops at the first failure, names the card, and logs the ones already moved', async () => {
    // given
    const fetchFn = transitionsFetch([{ id: '41', to: { name: 'Done' } }], (path) =>
      path.includes('HALO-21') ? 400 : 204,
    );
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const client = new JiraClient(creds, fetchFn, logger);
    // when
    const result = client.moveToDone(['HALO-20', 'HALO-21', 'HALO-22']);
    // then
    await expect(result).rejects.toThrow('moving HALO-21 to Done: Jira returned 400');
    expect(logger.info.mock.calls).toEqual([['jira', 'moved to Done', { key: 'HALO-20' }]]);
    expect(vi.mocked(fetchFn).mock.calls.some(([url]) => urlOf(url).includes('HALO-22'))).toBe(false);
  });

  test('moveToDone says so when a card has no way to Done', async () => {
    // given
    const client = new JiraClient(creds, transitionsFetch([{ id: '11', to: { name: 'In Progress' } }]));
    // when
    const result = client.moveToDone(['HALO-20']);
    // then
    await expect(result).rejects.toThrow('moving HALO-20 to Done: no transition to Done');
  });

  test('moveToSprint assigns each card to the creds user after moving it', async () => {
    // given
    const fetchFn = moveFetch(() => 204);
    const client = new JiraClient(creds, fetchFn);
    const { accountId } = JSON.parse(fixture('myself.json')) as { accountId: string };
    // when
    await client.moveToSprint(6, ['HALO-20', 'HALO-21']);
    // then
    const writes = vi
      .mocked(fetchFn)
      .mock.calls.filter(([, init]) => init?.method === 'POST' || init?.method === 'PUT')
      .map(([url, init]) => ({ url: urlOf(url), method: init?.method, body: init?.body }));
    expect(writes).toEqual([
      { url: `${creds.site}/rest/agile/1.0/sprint/6/issue`, method: 'POST', body: '{"issues":["HALO-20","HALO-21"]}' },
      { url: `${creds.site}/rest/api/3/issue/HALO-20/assignee`, method: 'PUT', body: JSON.stringify({ accountId }) },
      { url: `${creds.site}/rest/api/3/issue/HALO-21/assignee`, method: 'PUT', body: JSON.stringify({ accountId }) },
    ]);
  });

  test('myself reads the account id once', async () => {
    // given
    const fetchFn = moveFetch(() => 204);
    const client = new JiraClient(creds, fetchFn);
    const { accountId } = JSON.parse(fixture('myself.json')) as { accountId: string };
    // when
    const got = [await client.myself(), await client.myself()];
    // then
    expect(got).toEqual([accountId, accountId]);
    expect(vi.mocked(fetchFn).mock.calls.map(([url]) => urlOf(url))).toEqual([`${creds.site}/rest/api/3/myself`]);
  });

  test('myself asks Jira again after a failure', async () => {
    // given
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response(fixture('myself.json')));
    const client = new JiraClient(creds, fetchFn);
    const { accountId } = JSON.parse(fixture('myself.json')) as { accountId: string };
    // when
    const first = client.myself();
    // then
    await expect(first).rejects.toThrow('reading current user: Jira returned 503');
    // when
    const second = await client.myself();
    // then
    expect(second).toBe(accountId);
  });

  test('moveToSprint rejects naming the card whose assignment fails', async () => {
    // given
    const fetchFn = moveFetch((path) => (path === '/rest/api/3/issue/HALO-21/assignee' ? 400 : 204));
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = client.moveToSprint(6, ['HALO-20', 'HALO-21']);
    // then
    await expect(got).rejects.toThrow('moving cards to sprint: assigning HALO-21: Jira returned 400');
  });

  test('moveToSprint rejects naming the user lookup when it fails and assigns nobody', async () => {
    // given
    const fetchFn = vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        new Response(null, { status: new URL(urlOf(input)).pathname === '/rest/api/3/myself' ? 401 : 204 }),
      ),
    );
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = client.moveToSprint(6, ['HALO-20']);
    // then
    await expect(got).rejects.toThrow('moving cards to sprint: reading current user: Jira returned 401');
    expect(vi.mocked(fetchFn).mock.calls.filter(([, init]) => init?.method === 'PUT')).toEqual([]);
  });

  test('moveToSprint rejects when Jira returns 400', async () => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 400 })));
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = client.moveToSprint(6, ['HALO-20']);
    // then
    await expect(got).rejects.toThrow('moving cards to sprint: Jira returned 400');
  });

  test('sends basic auth from email and token', async () => {
    // given
    const fetchFn = fakeFetch(activeRoutes);
    const client = new JiraClient(creds, fetchFn);
    // when
    await client.activeSprint(7);
    // then
    const init = vi.mocked(fetchFn).mock.calls[0]?.[1];
    const want = `Basic ${Buffer.from('me@example.com:secret').toString('base64')}`;
    expect(new Headers(init?.headers).get('Authorization')).toBe(want);
  });

  test('rejects when Jira returns 401', async () => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 401 })));
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = client.activeSprint(7);
    // then
    await expect(got).rejects.toThrow('fetching sprint: Jira returned 401');
  });

  test('rejects with the cause on a network error', async () => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('getaddrinfo ENOTFOUND')));
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = client.activeSprint(7);
    // then
    await expect(got).rejects.toThrow('fetching sprint: getaddrinfo ENOTFOUND');
  });

  test.each([
    {
      name: 'getCard gets a 401',
      call: (c: JiraClient) => c.getCard('HALO-19'),
      body: '',
      status: 401,
      want: 'fetching card: Jira returned 401',
    },
    {
      name: 'the sprint response has an unexpected shape',
      call: (c: JiraClient) => c.activeSprint(7),
      body: '{"sprints":[]}',
      status: 200,
      want: 'fetching sprint: ',
    },
    {
      name: 'a card has a status outside the four Maple knows',
      call: (c: JiraClient) => c.getCard('HALO-19'),
      body: fixture('issue.json').replaceAll('"name": "To Do"', '"name": "Backlog"'),
      status: 200,
      want: 'fetching card: ',
    },
  ])('rejects when $name', async ({ call, body, status, want }) => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = call(client);
    // then
    await expect(got).rejects.toThrow(want);
  });

  test.each([
    {
      name: 'field errors',
      body: '{"errorMessages":[],"errors":{"description":"The entered text is too long."}}',
      want: 'creating issue: Jira returned 400: description: The entered text is too long.',
    },
    {
      name: 'error messages',
      body: '{"errorMessages":["Issue type is required."],"errors":{}}',
      want: 'creating issue: Jira returned 400: Issue type is required.',
    },
    { name: 'a body that is not JSON', body: '<html>', want: 'creating issue: Jira returned 400' },
  ])('createIssue includes Jira $name in the error', async ({ body, want }) => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status: 400 })));
    const client = new JiraClient(creds, fetchFn);
    const doc = { version: 1, type: 'doc', content: [] };
    // when
    const got = client.createIssue({ projectKey: 'MPL', summary: 'x', description: doc, parentKey: null, labels: [] });
    // then
    await expect(got).rejects.toThrow(new Error(want));
  });

  test.each([
    { name: 'with a parent', parentKey: 'MPL-70', labels: [], parent: { key: 'MPL-70' } },
    { name: 'without a parent', parentKey: null, labels: ['needs-refinement'], parent: undefined },
  ])('createIssue posts the issue and returns its key and url $name', async ({ parentKey, labels, parent }) => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response(fixture('create-issue.json'))));
    const client = new JiraClient(creds, fetchFn);
    const doc = { version: 1, type: 'doc', content: [] };
    // when
    const got = await client.createIssue({
      projectKey: 'MPL',
      summary: 'Crash on start',
      description: doc,
      parentKey,
      labels,
    });
    // then
    expect(got).toEqual({ key: 'MPL-80', url: 'https://example.atlassian.net/browse/MPL-80' });
    const [input, init] = vi.mocked(fetchFn).mock.calls[0] ?? [];
    expect(input).toBe('https://example.atlassian.net/rest/api/3/issue');
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Authorization')).toBe(`Basic ${Buffer.from('me@example.com:secret').toString('base64')}`);
    const body = JSON.parse(init?.body as string) as { fields: Record<string, unknown> };
    expect(body.fields).toEqual({
      project: { key: 'MPL' },
      summary: 'Crash on start',
      issuetype: { name: 'Task' },
      description: doc,
      labels,
      parent,
    });
    expect(Object.hasOwn(body.fields, 'parent')).toBe(parent !== undefined);
  });

  test('createIssue rejects when Jira returns 400', async () => {
    // given
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 400 })));
    const client = new JiraClient(creds, fetchFn);
    // when
    const got = client.createIssue({ projectKey: 'MPL', summary: 's', description: {}, parentKey: null, labels: [] });
    // then
    await expect(got).rejects.toThrow('creating issue: Jira returned 400');
  });
});
