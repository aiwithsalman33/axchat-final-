import { describe, expect, it } from 'vitest'

import { copyName, groupByName, splitVariables } from './template-text'

describe('splitVariables', () => {
  it('separates placeholders from the text around them', () => {
    expect(splitVariables('Hi *{{1}}*, bye {{name}}')).toEqual([
      { text: 'Hi *', variable: false },
      { text: '{{1}}', variable: true },
      { text: '*, bye ', variable: false },
      { text: '{{name}}', variable: true },
    ])
  })
  it('leaves text without placeholders alone', () => {
    expect(splitVariables('{{ not closed')).toEqual([{ text: '{{ not closed', variable: false }])
    expect(splitVariables('')).toEqual([])
  })
})

describe('groupByName', () => {
  it('keeps translations together and the order of first appearance', () => {
    const rows = [
      { name: 'b', id: 1 },
      { name: 'a', id: 2 },
      { name: 'b', id: 3 },
    ]
    expect(groupByName(rows).map((g) => g.map((r) => r.id))).toEqual([[1, 3], [2]])
  })
})

describe('copyName', () => {
  it('never reuses a name', () => {
    expect(copyName('hi', ['hi'])).toBe('hi_copy')
    expect(copyName('hi', ['hi', 'hi_copy', 'hi_copy_2'])).toBe('hi_copy_3')
  })
})
