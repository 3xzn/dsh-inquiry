import test from 'node:test'
import assert from 'node:assert/strict'
import { studyView } from '../core-study.js'

const say = (id, role, kind, text, links = []) => ({
  op: 'say',
  id,
  role,
  args: { kind, text, links },
})

const statement = (id, patch = {}) => ({
  id,
  historical: false,
  review: [],
  changed: [],
  unknown: [],
  missing: [],
  ...patch,
})

const snapshot = (items, statements, through = items.length) => ({
  items,
  statements,
  heads: [],
  through,
})

test('授权边保留与裁剪', () => {
  const items = [
    say('evt-account', 'agent', 'account', '同一解释回应两问', [
      { as: 'responds', id: 'evt-q1' },
      { as: 'responds', id: 'evt-q2' },
      { as: 'basis', id: 'evt-attempt' },
      { as: 'connection', id: 'evt-hidden' },
    ]),
    say('evt-q1', 'owner', 'question', '第一问'),
    say('evt-q2', 'owner', 'question', '第二问'),
    say('evt-attempt', 'owner', 'attempt', '我的尝试'),
    say('evt-hidden', 'agent', 'reason', '未授权连接说明'),
  ]
  const view = studyView(snapshot(items, items.map(({ id }) => statement(id))), {
    A1: 'evt-account',
    Q1: 'evt-q1',
    Q2: 'evt-q2',
    T1: 'evt-attempt',
  })

  assert.equal(view.version, 2)
  assert.equal(view.partial, true)
  assert.deepEqual(view.items.map(({ key }) => key), ['A1', 'Q1', 'Q2', 'T1'])

  const account = view.items.find(({ key }) => key === 'A1')
  assert.equal(account.kind, 'account')
  assert.equal(account.speaker, 'agent')
  assert.deepEqual(account.links, [
    { as: 'responds', id: 'Q1' },
    { as: 'responds', id: 'Q2' },
    { as: 'basis', id: 'T1' },
  ])

  const serialized = JSON.stringify(view)
  assert.equal(serialized.includes('evt-hidden'), false)
  assert.equal(serialized.includes('未授权连接说明'), false)
})

test('可见说法筛选', () => {
  const items = [
    say('evt-q', 'owner', 'question', '可见的问题'),
    say('evt-account', 'agent', 'account', '有缺口的解释', [
      { as: 'responds', id: 'evt-q' },
    ]),
    say('evt-historical', 'owner', 'question', '已更正的旧说'),
    say('evt-review', 'owner', 'question', '待复核的说法'),
    say('evt-changed', 'owner', 'question', '被变动的引用'),
    say('evt-unknown', 'owner', 'question', '带未知扩展的说法'),
    say('evt-unauthorized', 'owner', 'question', '未授权的说法'),
  ]
  const statements = [
    statement('evt-q'),
    statement('evt-account', { missing: ['basis', 'connection', 'result'] }),
    statement('evt-historical', { historical: true }),
    statement('evt-review', { review: ['evt-q'] }),
    statement('evt-changed', { changed: ['evt-q'] }),
    statement('evt-unknown', { unknown: ['x.note'] }),
    statement('evt-unauthorized'),
  ]
  const view = studyView(snapshot(items, statements), {
    Q1: 'evt-q',
    A1: 'evt-account',
    H1: 'evt-historical',
    R1: 'evt-review',
    C1: 'evt-changed',
    U1: 'evt-unknown',
  })

  assert.deepEqual(view, {
    version: 2,
    partial: true,
    items: [
      { key: 'Q1', kind: 'question', speaker: 'owner', text: '可见的问题', links: [] },
      {
        key: 'A1',
        kind: 'account',
        speaker: 'agent',
        text: '有缺口的解释',
        links: [{ as: 'responds', id: 'Q1' }],
      },
    ],
  })

  const serialized = JSON.stringify(view)
  for (const { id } of items) {
    assert.equal(serialized.includes(id), false, `不应包含原始编号 ${id}`)
  }
})

test('私人内容不外泄', () => {
  const items = [
    say('evt-account', 'agent', 'account', '可共享的解释', [
      { as: 'responds', id: 'evt-q' },
      { as: 'basis', id: 'evt-guidance' },
      { as: 'connection', id: 'evt-intent' },
    ]),
    say('evt-q', 'owner', 'question', '可共享的问题'),
    say('evt-guidance', 'agent', 'guidance', '私人的指导内容'),
    say('evt-intent', 'owner', 'intent', '私人的意向内容'),
  ]
  const view = studyView(
    snapshot(items, items.map(({ id }) => statement(id))),
    {
      A1: 'evt-account',
      Q1: 'evt-q',
      G1: 'evt-guidance',
      I1: 'evt-intent',
    },
  )

  assert.deepEqual(view, {
    version: 2,
    partial: true,
    items: [
      {
        key: 'A1',
        kind: 'account',
        speaker: 'agent',
        text: '可共享的解释',
        links: [{ as: 'responds', id: 'Q1' }],
      },
      { key: 'Q1', kind: 'question', speaker: 'owner', text: '可共享的问题', links: [] },
    ],
  })

  const serialized = JSON.stringify(view)
  for (const hidden of [
    'evt-guidance',
    'evt-intent',
    'G1',
    'I1',
    '私人的指导内容',
    '私人的意向内容',
  ]) {
    assert.equal(serialized.includes(hidden), false, `不应出现 ${hidden}`)
  }
})
