import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';

let server;
let baseUrl;

before(async () => {
  server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

function request(method, path, body) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('todo API', () => {
  it('creates and lists todos', async () => {
    const created = await request('POST', '/api/todos', { title: 'Write tests' });
    assert.equal(created.status, 201);
    const todo = await created.json();
    assert.equal(todo.title, 'Write tests');
    assert.equal(todo.done, false);

    const list = await (await request('GET', '/api/todos')).json();
    assert.ok(list.some((t) => t.id === todo.id));
  });

  it('marks a todo as done', async () => {
    const todo = await (await request('POST', '/api/todos', { title: 'Ship it' })).json();
    const res = await request('PATCH', `/api/todos/${todo.id}`, { done: true });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).done, true);
  });

  it('rejects a non-boolean done flag', async () => {
    const todo = await (await request('POST', '/api/todos', { title: 'Validate' })).json();
    const res = await request('PATCH', `/api/todos/${todo.id}`, { done: 'yes' });
    assert.equal(res.status, 400);
  });

  it('deletes a todo', async () => {
    const todo = await (await request('POST', '/api/todos', { title: 'Remove me' })).json();
    assert.equal((await request('DELETE', `/api/todos/${todo.id}`)).status, 204);
    assert.equal((await request('GET', `/api/todos/${todo.id}`)).status, 404);
  });

  it('trims surrounding whitespace from a valid title', async () => {
    const res = await request('POST', '/api/todos', { title: '  Trim me \t' });
    assert.equal(res.status, 201);
    assert.equal((await res.json()).title, 'Trim me');
  });

  it('rejects a create request without a title', async () => {
    const res = await request('POST', '/api/todos', { done: false });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /title/);
  });

  it('rejects a non-string title on create', async () => {
    for (const title of [42, null, true, ['a'], { text: 'a' }]) {
      const res = await request('POST', '/api/todos', { title });
      assert.equal(res.status, 400, `title ${JSON.stringify(title)} should be rejected`);
      assert.match((await res.json()).error, /title/);
    }
  });

  it('rejects an empty or whitespace-only title on create', async () => {
    for (const title of ['', '   ', '\t\n']) {
      const res = await request('POST', '/api/todos', { title });
      assert.equal(res.status, 400, `title ${JSON.stringify(title)} should be rejected`);
      assert.match((await res.json()).error, /title/);
    }
  });

  it('trims and validates the title on PATCH', async () => {
    const todo = await (await request('POST', '/api/todos', { title: 'Old' })).json();
    const res = await request('PATCH', `/api/todos/${todo.id}`, { title: '  New  ' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).title, 'New');

    for (const title of ['', '  ', 7, null]) {
      const bad = await request('PATCH', `/api/todos/${todo.id}`, { title });
      assert.equal(bad.status, 400, `title ${JSON.stringify(title)} should be rejected`);
      assert.match((await bad.json()).error, /title/);
    }
    const unchanged = await (await request('GET', `/api/todos/${todo.id}`)).json();
    assert.equal(unchanged.title, 'New');
  });

  it('returns 404 for unknown routes', async () => {
    assert.equal((await request('GET', '/nope')).status, 404);
  });

  it('returns 400 for invalid JSON', async () => {
    const res = await fetch(`${baseUrl}/api/todos`, { method: 'POST', body: '{broken' });
    assert.equal(res.status, 400);
  });
});
