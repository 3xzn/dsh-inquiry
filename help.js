import { readFileSync } from 'node:fs'
import { isEnglish, tr } from './language.js'

// Section IDs are part of the tool contract. The same Markdown is readable
// on GitHub and in DSH. Loading a section must never require a learning DB.
export const helpTopics = [
  'overview', 'start', 'teach', 'ask', 'review', 'resume', 'view', 'sources', 'organize',
  'record', 'extensions', 'atlas', 'go', 'graph', 'develop', 'privacy', 'fix',
]

export function inquiryHelp({ topic = 'overview', locale } = {}) {
  const english = locale === undefined ? isEnglish() : locale === 'en'
  if (locale !== undefined && !['zh', 'en'].includes(locale)) {
    throw new Error(tr('语言请选择 zh 或 en', 'Choose zh or en for locale'))
  }
  if (!helpTopics.includes(topic)) {
    throw new Error(english ? 'Unknown help topic. Omit topic for the index.' : '未知帮助主题。省略 topic 查看目录。')
  }
  const pages = english
    ? ['./docs/PRACTICE.en.md','./docs/AGENT.en.md', './docs/COMPANIONS.en.md']
    : ['./docs/PRACTICE.md','./docs/AGENT.md', './docs/COMPANIONS.md']
  const sections = new Map()
  for (const file of pages) {
    const guide = readFileSync(new URL(file, import.meta.url), 'utf8')
    for (const section of guide.split(/^## /m).slice(1)) {
      sections.set(section.split(' · ', 1)[0], section.trim())
    }
  }
  const selected = sections.get(topic)
  if (!selected || (topic === 'overview' && helpTopics.some(key => !sections.has(key)))) throw new Error(english ? 'Missing guide section. Check the plugin installation.' : '手册章节缺失，请核对插件安装。')
  // Relative links work in the repository. Chat readers need a usable URL.
  const page = '## ' + selected.replace(/\]\(([\w.-]+\.md)\)/g,
    '](https://github.com/3xzn/dsh-inquiry/blob/main/docs/$1)')
  if (topic !== 'overview') return page
  const index = helpTopics.slice(1).map(key => '- ' + sections.get(key).split('\n', 1)[0]).join('\n')
  return page + '\n\n' + index
}
