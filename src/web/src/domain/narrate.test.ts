import { describe, expect, it } from 'vitest'
import type { Query } from '../api/contract'
import { allowedTree, deniedTree, exampleModel } from '../test/exampleModel'
import { narrate, sentenceText, tupleSentences } from './narrate'
import { parseTuples } from './tuples'

const check = (subjectId: string): Query => ({
  kind: 'check', entityType: 'organisation', entityId: 'dept', permission: 'manage_users', subjectType: 'user', subjectId,
})

describe('narrate', () => {
  it('explains an allowed check along the deciding branch only', () => {
    const s = narrate(check('kim'), { kind: 'check', allowed: true, explain: allowedTree })
    expect(sentenceText(s)).toBe(
      'Yes. kim is user_manager of organisation:acme, so kim → manage_users on organisation:acme. ' +
        'organisation:acme is parent of organisation:dept, so kim → manage_users on organisation:dept.',
    )
  })

  it('explains a denied check by listing what was missing', () => {
    const s = narrate(check('ben'), { kind: 'check', allowed: false, explain: deniedTree })
    expect(sentenceText(s)).toBe('No. ben has none of: user_manager on organisation:dept, manage_users via parent.')
  })

  it('tags segments so the UI can render chips', () => {
    const s = narrate(check('ben'), { kind: 'check', allowed: false, explain: deniedTree })
    expect(s.filter((x) => x.kind === 'subject').map((x) => x.text)).toEqual(['ben'])
    expect(s.some((x) => x.kind === 'object' && x.text === 'organisation:dept')).toBe(true)
  })

  it('narrates lookups, empty lookups and errors', () => {
    const q: Query = { kind: 'lookupEntity', entityType: 'organisation', permission: 'manage_users', subjectType: 'user', subjectId: 'kim' }
    expect(sentenceText(narrate(q, { kind: 'lookupEntity', entityIds: ['acme', 'dept'] }))).toBe(
      'kim can manage_users on: organisation:acme, organisation:dept',
    )
    expect(sentenceText(narrate(q, { kind: 'lookupEntity', entityIds: [] }))).toBe('kim can manage_users on no organisation at all.')
    expect(sentenceText(narrate(q, { kind: 'error', message: 'boom' }))).toBe('Could not run this query: boom')
  })
})

describe('tupleSentences', () => {
  const read = (text: string) => tupleSentences(parseTuples(text), exampleModel).map(sentenceText)

  it('keeps the type for a subject that is not subject-only', () => {
    expect(read('organisation:dept#parent@organisation:acme')).toEqual(['organisation:acme is parent of organisation:dept'])
  })

  it('uses the bare id for a subject-only type', () => {
    expect(read('organisation:acme#member@user:kim')).toEqual(['kim is member of organisation:acme'])
  })

  it('shows a userset subject as type:id#relation', () => {
    expect(read('organisation:dept#member@organisation:acme#member')).toEqual(['organisation:acme#member is member of organisation:dept'])
  })
})
