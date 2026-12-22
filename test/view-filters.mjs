import { buildView, renderView } from '../view.js'

export function checkFilters({ mem, rows, check, base, q1, l1, q4, rendered }) {
  const q3 = base.questions.find((question) => question.question === '协议逆向从哪一层起手？')
  const multiDomain = buildView(base, { domains: ['逆向工程', '协议逆向'] })
  check('multiple selected tags require every tag',
    multiDomain.counts.lines === 1 && multiDomain.entries.length === 1 && multiDomain.entries[0].questionId === q3.id
      && multiDomain.scope.domains.join('|') === '逆向工程|协议逆向',
    JSON.stringify({ counts: multiDomain.counts, scope: multiDomain.scope }))
  const partialDomain = buildView(base, { domains: ['数学分析', '协议逆向'] })
  check('a record missing one selected tag is excluded', partialDomain.counts.lines === 0 && partialDomain.entries.length === 0)
  const duplicateDomains = buildView(base, { domains: ['逆向工程', '协议逆向', '逆向工程'], domain: '协议逆向' })
  check('duplicate selected tags are ignored in the view scope and results',
    duplicateDomains.scope.domains.join('|') === '逆向工程|协议逆向' && duplicateDomains.counts.lines === 1,
    JSON.stringify(duplicateDomains.scope))
  const arrayDomain = buildView(base, { domain: ['逆向工程', '协议逆向'] })
  check('domain also accepts an array for existing callers', arrayDomain.counts.lines === 1 && arrayDomain.scope.domain === '逆向工程、协议逆向')
  const multiMap = buildView(base, { depth: 'map', domains: ['逆向工程', '协议逆向'] })
  check('multi-tag filtering also applies to the map', multiMap.counts.lines === 1 && multiMap.groups.length === 1 && multiMap.groups[0].key === '计算机科学')

  // 6) qa：未答问题出现（kind:'question' / status:'unanswered'）；每条线与所有档都保留 questionId/sourceKind。
  for (const depth of ['index', 'argument', 'genesis']) {
    const view = buildView(base, { axis: 'qa', depth })
    const line1 = view.entries.find((item) => item.id === l1.id)
    const un = view.entries.find((item) => item.id === q4.id)
    check(`qa keeps questionId and sourceKind on lines and the unanswered question (${depth})`,
      line1.questionId === q1.id && line1.sourceKind === 'he_asked'
        && un.kind === 'question' && un.status === 'unanswered' && un.questionId === q4.id
        && un.sourceKind === 'he_asked' && un.lineId === '',
      JSON.stringify({ line: [line1.questionId, line1.sourceKind], unanswered: [un.kind, un.status, un.questionId] }))
    check(`qa Markdown shows the unanswered question (${depth})`,
      renderView(view).includes('n 不是 2 的幂时，紧界还能再收紧吗'))
  }
  check('the qa reference view renders the unanswered question too',
    rendered.includes('n 不是 2 的幂时，紧界还能再收紧吗'))
  const overrideRows = {
    ...base,
    lines: base.lines.map((row) => row.id === l1.id ? { ...row, sourceKind: 'reconstructed' } : row),
  }
  check('a line-level sourceKind from viewRows wins over the question fallback',
    buildView(overrideRows, { axis: 'qa', depth: 'index' }).entries.find((item) => item.id === l1.id).sourceKind === 'reconstructed')

  // 7) 疑问的推测 / 历史来源：所有档都带标识。
  const sourceQuestions = [
    { id: 'qs-rec', at: 100, sessionId: 's-src', question: '从陈述里提炼的推测疑问？', object: '来源对象', domains: '[]', follows: '', sourceKind: 'reconstructed', needsReview: 1 },
    { id: 'qs-old', at: 200, sessionId: 's-src', question: '老库里的历史疑问？', object: '来源对象', domains: '[]', follows: '', sourceKind: 'unknown', needsReview: 0 },
  ]
  const sourceLines = sourceQuestions.map((question, i) => ({
    id: `ls-${i}`,
    at: 110 + i * 100,
    status: 'proposed',
    openText: '',
    connection: '来源连接',
    result: '来源结果',
    question: question.question,
    quote: '',
    object: '来源对象',
    objectType: '',
    intent: '',
    domains: '[]',
    sessionId: 's-src',
    messageId: '',
    questionId: question.id,
    answerId: `as-${i}`,
    sourceKind: question.sourceKind,
  }))
  const sourceRows = {
    sessions: [{ id: 's-src', topic: '来源' }],
    questions: sourceQuestions,
    lines: sourceLines,
    grounds: [],
    links: [],
  }
  for (const depth of ['index', 'argument', 'genesis']) {
    const view = buildView(sourceRows, { axis: 'qa', depth })
    const rec = view.entries.find((item) => item.id === 'ls-0')
    const old = view.entries.find((item) => item.id === 'ls-1')
    const text = renderView(view)
    check(`all depths keep sourceKind and mark the reconstructed / historical question (${depth})`,
      rec.sourceKind === 'reconstructed' && old.sourceKind === 'unknown'
        && rec.questionId === 'qs-rec' && old.questionId === 'qs-old'
        && text.includes('推测') && text.includes('历史来源'),
      JSON.stringify({ rec: rec.sourceKind, old: old.sourceKind }))
    const followView = buildView(sourceRows, { axis: 'followup', depth })
    const followText = renderView(followView)
    check(`followup marks reconstructed / historical sources at every depth (${depth})`,
      followView.entries.find((item) => item.id === 'qs-rec').sourceKind === 'reconstructed'
        && followView.entries.find((item) => item.id === 'qs-old').sourceKind === 'unknown'
        && followText.includes('推测') && followText.includes('历史来源'))
  }

  // 8) pending 的五种条件；已确认有替代解释的旧拒绝不算 pending。
  mem.saveSession('s3', { workspace: 'demo', topic: '待处理会话' })
  const pObj = '待处理对象'
  const askP = (question) => mem.recordEvent({
    sessionId: 's3', kind: 'question', sourceKind: 'he_asked', object: pObj, question, domains: ['待处理领域'],
  })
  const qP1 = askP('还没回答的疑问？')
  const aP2 = mem.recordEvent({ sessionId: 's3', kind: 'answer', messageId: 'msg-p2', result: 'p2 回答' })
  const qP2 = askP('明确不懂的疑问？')
  const lP2 = mem.recordLine({ questionId: qP2.id, answerEventId: aP2.id, connection: 'p2 连接', result: 'p2 结果' })
  mem.setLineStatusForMessage('s3', 'msg-p2', lP2.id, 'rejected')

  const aP3 = mem.recordEvent({ sessionId: 's3', kind: 'answer', messageId: 'msg-p3', result: 'p3 回答' })
  const qP3 = askP('有确认替代解释的旧拒绝？')
  const lP3old = mem.recordLine({ questionId: qP3.id, answerEventId: aP3.id, connection: '旧拒绝连接', result: '旧拒绝的结果', open: '旧拒绝时还没懂的点' })
  const lP3new = mem.recordLine({ questionId: qP3.id, answerEventId: aP3.id, connection: '新确认连接', result: '新确认解释' })
  mem.setLineStatusForMessage('s3', 'msg-p3', lP3old.id, 'rejected')
  mem.setLineStatusForMessage('s3', 'msg-p3', lP3new.id, 'confirmed')

  const qP4 = askP('状态仍是 open 的疑问？')
  const aP4 = mem.recordEvent({ sessionId: 's3', kind: 'answer', result: 'p4 回答' })
  const lP4 = mem.recordLine({ questionId: qP4.id, answerEventId: aP4.id, connection: 'p4 连接', result: 'p4 结果', status: 'open' })

  const qP5 = askP('根据还有效、没有 open 的疑问？')
  const aP5 = mem.recordEvent({ sessionId: 's3', kind: 'answer', result: 'p5 回答' })
  const gP5 = mem.recordGround({ kind: 'premise', content: '仍有效的根据 p5' })
  const lP5 = mem.recordLine({ questionId: qP5.id, answerEventId: aP5.id, connection: 'p5 连接', result: 'p5 结果', grounds: [{ id: gP5.id }] })

  const qP6 = askP('旧根据已失效的疑问？')
  const aP6 = mem.recordEvent({ sessionId: 's3', kind: 'answer', result: 'p6 回答' })
  const gP6old = mem.recordGround({ kind: 'premise', content: '将被取代的旧根据 p6' })
  const lP6 = mem.recordLine({ questionId: qP6.id, answerEventId: aP6.id, connection: 'p6 连接', result: 'p6 结果', grounds: [{ id: gP6old.id }] })
  mem.recordGround({ kind: 'premise', content: '替代旧根据的新根据 p6', supersedes: gP6old.id })

  const qP7 = askP('还有未决文本的疑问？')
  const aP7 = mem.recordEvent({ sessionId: 's3', kind: 'answer', result: 'p7 回答' })
  const lP7 = mem.recordLine({ questionId: qP7.id, answerEventId: aP7.id, connection: 'p7 连接', result: 'p7 结果', open: '仍未解决的小尾巴' })

  const fixtureRows = rows()
  const pending = buildView(fixtureRows, { axis: 'qa', depth: 'index', object: pObj, filter: 'pending' })
  const pendingIds = pending.entries.map((item) => item.id)
  check('pending keeps unanswered, rejected, open-text, status-open and stale-ground lines',
    pendingIds.includes(qP1.id) && pendingIds.includes(lP2.id) && pendingIds.includes(lP4.id)
      && pendingIds.includes(lP6.id) && pendingIds.includes(lP7.id),
    JSON.stringify(pendingIds))
  check('pending excludes a rejected line once the same question has a confirmed alternative',
    !pendingIds.includes(lP3old.id) && !pendingIds.includes(lP3new.id) && !pendingIds.includes(qP3.id)
      && !pendingIds.includes(lP5.id),
    JSON.stringify(pendingIds))
  const pendingById = new Map(pending.entries.map((item) => [item.id, item]))
  check('pending reasons name the condition',
    pendingById.get(lP2.id).pendingReasons.includes('rejected')
      && pendingById.get(lP4.id).pendingReasons.includes('status-open')
      && pendingById.get(lP6.id).pendingReasons.includes('ground')
      && pendingById.get(lP7.id).pendingReasons.includes('open-text')
      && pendingById.get(qP1.id).pendingReasons.includes('unanswered'))
  check('pending view counts describe the narrowed set',
    pending.counts.lines === 4 && pending.counts.unanswered === 1 && pending.counts.questionEvents === 5,
    JSON.stringify(pending.counts))
  check('pending scope is reported', pending.scope.object === pObj && pending.scope.filter === 'pending' && pending.scope.sessionId === '')
  const objOnly = buildView(fixtureRows, { axis: 'qa', depth: 'index', object: pObj })
  check('default is no pending filter',
    objOnly.scope.filter === '' && objOnly.counts.lines === 7 && objOnly.entries.length === 8
      && objOnly.entries.some((item) => item.id === lP3old.id) && objOnly.entries.some((item) => item.id === lP5.id)
      && objOnly.entries.some((item) => item.kind === 'question' && item.id === qP1.id),
    JSON.stringify({ lines: objOnly.counts.lines, entries: objOnly.entries.length }))
  const nearObj = buildView(fixtureRows, { axis: 'qa', object: '待处理' })
  check('object filter is exact, not substring', nearObj.entries.length === 0 && nearObj.counts.lines === 0)
  const scoped = [
    buildView(fixtureRows, { axis: 'qa', object: pObj }),
    buildView(fixtureRows, { axis: 'time', object: pObj }),
    buildView(fixtureRows, { axis: 'followup', object: pObj }),
    buildView(fixtureRows, { axis: 'topic', object: pObj }),
    buildView(fixtureRows, { depth: 'map', object: pObj }),
  ]
  check('every axis and the map carry object and filter in scope and keep counts',
    scoped.every((view) => view.scope.object === pObj && view.scope.filter === ''
      && view.counts && typeof view.counts.lines === 'number' && view.counts.lines === 7))
  check('counts keeps all original keys',
    Object.keys(scoped[0].counts).sort().join(',')
      === 'answerOnly,chains,confirmed,grounds,lines,openItems,openQuestions,questionEvents,questions,rejected,sessions,unanswered')
  const pendingScoped = [
    buildView(fixtureRows, { axis: 'qa', object: pObj, filter: 'pending' }),
    buildView(fixtureRows, { axis: 'time', object: pObj, filter: 'pending' }),
    buildView(fixtureRows, { axis: 'followup', object: pObj, filter: 'pending' }),
    buildView(fixtureRows, { axis: 'topic', object: pObj, filter: 'pending' }),
    buildView(fixtureRows, { depth: 'map', object: pObj, filter: 'pending' }),
  ]
  check('filter=pending is carried in scope and narrows lines on every axis',
    pendingScoped.every((view) => view.scope.filter === 'pending' && view.counts.lines === 4))
  const pendingFollow = pendingScoped[2]
  const pendingFollowIds = pendingFollow.entries.map((item) => item.id)
  check('pending followup keeps pending questions and the unanswered one',
    pendingFollowIds.includes(qP1.id) && pendingFollowIds.includes(qP2.id) && pendingFollowIds.includes(qP4.id)
      && pendingFollowIds.includes(qP6.id) && pendingFollowIds.includes(qP7.id)
      && !pendingFollowIds.includes(qP3.id) && !pendingFollowIds.includes(qP5.id),
    JSON.stringify(pendingFollowIds))

  // 失效根据也包含 refuted（合成改状态，不动库）。
  const refutedRows = {
    ...fixtureRows,
    grounds: fixtureRows.grounds.map((ground) => ground.id === gP5.id ? { ...ground, status: 'refuted' } : ground),
  }
  const refutedPending = buildView(refutedRows, { axis: 'qa', depth: 'index', object: pObj, filter: 'pending' })
  check('a refuted ground also makes its line pending',
    refutedPending.entries.some((item) => item.id === lP5.id)
      && refutedPending.entries.find((item) => item.id === lP5.id).pendingReasons.includes('ground'))

  // 9) 论证 / 发生 Markdown 呈现根据修订状态；反馈确认是自述。
  const argP = buildView(fixtureRows, { axis: 'qa', depth: 'argument', object: pObj })
  const argPText = renderView(argP)
  check('argument Markdown shows the revised ground status (superseded)',
    argPText.includes('已被取代') && argPText.includes('superseded') && argPText.includes('将被取代的旧根据 p6'))
  const genPText = renderView(buildView(fixtureRows, { axis: 'qa', depth: 'genesis', object: pObj }))
  check('genesis Markdown also shows the revised ground status',
    genPText.includes('已被取代') && genPText.includes('superseded'))
  const refutedText = renderView(buildView(refutedRows, { axis: 'qa', depth: 'argument', object: pObj }))
  check('argument Markdown shows a refuted ground status', refutedText.includes('已被反驳') && refutedText.includes('refuted'))
  const followPArg = buildView(fixtureRows, { axis: 'followup', depth: 'argument', object: pObj })
  check('followup argument Markdown shows the revised ground status', renderView(followPArg).includes('已被取代'))
  const selfText = renderView(buildView(rows(), { axis: 'qa', depth: 'index', object: '线段树数组上界 4n' }))
  check('feedback confirmation is rendered as self-report',
    selfText.includes('自述') && selfText.includes('已理解（反馈确认，自述）') && selfText.includes('口径：'))
}
