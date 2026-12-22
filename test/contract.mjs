/**
 * 语言契约检查的纯函数测试（不依赖 DSH / SQLite）。
 * 运行：node test/contract.mjs
 */

import { CONTRACT_RULES, checkReply, looksLikeIdentifier } from '../contract.js'
import { createHarness } from './harness.mjs'

const { check, done } = createHarness('contract')

function rule(checks, name) {
  return checks.find((item) => item.rule === name)
}

console.log('contract rules:', CONTRACT_RULES.join(', '))

// 标题
{
  const chinese = checkReply('# 为什么是量词\n\n正文。')
  const heading = rule(chinese, 'heading_latin')
  check('Chinese heading is reported as a fact', heading !== undefined && heading.pass === 0)
  check('Chinese heading detail keeps the heading', heading?.detail.includes('为什么是量词') === true, heading?.detail)

  const english = checkReply('# Why quantifiers\n\n正文。')
  const ok = rule(english, 'heading_latin')
  check('English heading passes', ok !== undefined && ok.pass === 1)

  const mixed = checkReply('# 为什么是 quantifier\n\n正文。')
  check('Heading containing Latin passes', rule(mixed, 'heading_latin')?.pass === 1)

  const none = checkReply('正文，没有标题。')
  check('No heading means no heading row', rule(none, 'heading_latin') === undefined)

  const fenced = checkReply('```md\n# 代码里的标题\n```\n\n正文。')
  check('Heading inside a fence is ignored', rule(fenced, 'heading_latin') === undefined)

  const multiple = checkReply('# 一\n\n# Two\n\n# 三\n')
  const multi = rule(multiple, 'heading_latin')
  check('Multiple headings aggregate', multi?.pass === 0)
  check('Aggregate detail lists the bad headings', multi?.detail.includes('「一」') && multi?.detail.includes('「三」'), multi?.detail)
}

// 行内代码
{
  check('identifier-like detection: foo_中文', looksLikeIdentifier('foo_中文') === true)
  check('identifier-like detection: 2024_中文', looksLikeIdentifier('2024_中文') === true)
  check('identifier-like detection: 中文', looksLikeIdentifier('中文') === false)
  check('identifier-like detection: 中文/术语', looksLikeIdentifier('中文/术语') === false)
  check('identifier-like detection: two words', looksLikeIdentifier('foo bar') === false)

  const bad = checkReply('正文用 `foo_中文` 表示。')
  const terms = rule(bad, 'terms_ascii')
  check('identifier with CJK fails terms', terms?.pass === 0)
  check('terms detail keeps the code span', terms?.detail.includes('foo_中文') === true, terms?.detail)

  const chineseTerm = checkReply('正文用 `根据` 表示。')
  check('pure Chinese term is not checked', rule(chineseTerm, 'terms_ascii') === undefined)

  const ascii = checkReply('正文用 `foo_bar` 表示。')
  check('ASCII identifier passes terms', rule(ascii, 'terms_ascii')?.pass === 1)

  const fenced = checkReply('```js\nconst x = `foo_中文`\n```\n')
  check('inline code inside a fence is ignored', rule(fenced, 'terms_ascii') === undefined)
}

// 英文复述
{
  const sentence = 'This sentence is deliberately long enough to be checked as an English repeat.'
  const previous = `上一轮已经说过：${sentence}`
  const repeated = checkReply(`正文。\n\n${sentence}\n\n后续。`, { previousText: previous })
  const english = rule(repeated, 'english_repeat')
  check('verbatim English sentence from the previous reply fails', english?.pass === 0)
  check('repeat detail keeps the sentence', english?.detail.includes('deliberately long') === true, english?.detail)

  const fresh = checkReply('A different English sentence that is also long enough to be checked but not repeated.', { previousText: previous })
  check('fresh long English sentence passes', rule(fresh, 'english_repeat')?.pass === 1)

  const noPrevious = checkReply(sentence)
  check('no previous text means no repeat check', rule(noPrevious, 'english_repeat') === undefined)

  const short = checkReply('Too short to check.', { previousText: previous })
  check('short English sentence is ignored', rule(short, 'english_repeat') === undefined)

  const withCjk = checkReply('这是一句混了 English 的中文句子，所以不按英文句检查。', { previousText: previous })
  check('sentence with CJK is ignored', rule(withCjk, 'english_repeat') === undefined)
}

// 空文本
{
  check('empty text returns no checks', checkReply('').length === 0)
  check('whitespace returns no checks', checkReply('   \n').length === 0)
}

check('Chinese heading requested', !checkReply('# 中文标题', {contract:'标题全中文'}).length)
check('unrelated portrait', !checkReply('# 中文标题', {contract:'称我为小张'}).length)
check('English heading requested', checkReply('# 中文标题', {contract:'标题用英文'})[0]?.pass===0)
check('English negated', !checkReply('# 中文标题', {contract:'不要英文标题'}).length)
check('ASCII only when requested', checkReply('`file_文件`', {contract:'标识符用 ASCII'})[0]?.pass===0)
check('heading request in English', checkReply('# 例子', {contract:'Use English headings.'})[0]?.pass===0)
check('later correction takes priority', !checkReply('# 例子', {contract:'Use English headings. Chinese headings are fine.'}).length)
check('no implicit ASCII requirement', !checkReply('`file_文件`', {contract:'ASCII identifiers are optional.'}).length)
check('English ASCII request', checkReply('`file_文件`', {contract:'Use ASCII identifiers.'})[0]?.pass===0)
const repeated = 'A particular example can change how we understand the question.'
check('avoid repetition in English', checkReply(repeated,{previousText:repeated,contract:'Avoid repeating English sentences.'})[0]?.pass===0)
done()
