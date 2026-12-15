import { describe, expect, it } from 'vitest'
import { formatTuples, parseTuples } from './tuples'

describe('parseTuples', () => {
  it('parses relation, userset, attribute tuples and ignores comments and blanks', () => {
    const r = parseTuples(`// note

organisation:acme#member@user:kim
doc:slides#viewer@org:contoso#member
doc:slides$public = true
doc:slides$score = 4.5
doc:slides$title = "hi"`)
    expect(r.errors).toEqual([])
    expect(r.relations).toEqual([
      { entityType: 'organisation', entityId: 'acme', relation: 'member', subjectType: 'user', subjectId: 'kim' },
      { entityType: 'doc', entityId: 'slides', relation: 'viewer', subjectType: 'org', subjectId: 'contoso', subjectRelation: 'member' },
    ])
    expect(r.attributes.map((a) => a.value)).toEqual([true, 4.5, 'hi'])
    expect(r.relationLines).toEqual([3, 4])
  })

  it('reports each bad line with its 1-based number', () => {
    const r = parseTuples('good:1#r@user:a\nnonsense\ndoc:1$x = {bad')
    expect(r.relations).toHaveLength(1)
    expect(r.errors.map((e) => e.line)).toEqual([2, 3])
  })

  it('round-trips through the formatter', () => {
    const text = 'a:1#r@user:k\nb:2#s@a:1#r\nb:2$flag = false'
    const p = parseTuples(text)
    expect(formatTuples(p.relations, p.attributes)).toBe(text)
  })
})
