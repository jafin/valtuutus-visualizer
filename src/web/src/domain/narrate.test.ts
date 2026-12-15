import { describe, expect, it } from 'vitest'
import type { EvaluateRequest, EvaluateResponse, Query, SchemaModel } from '../api/contract'
import { allowedTree, deniedTree, exampleModel } from '../test/exampleModel'
import organisationsFixture from '../test/fixtures/organisations.json'
import projectsFixture from '../test/fixtures/projects.json'
import { colourMembers, narrate, sentenceText, subjectRef, tupleSentences } from './narrate'
import { projectsModel } from '../test/projectsModel'
import { parseTuples } from './tuples'

const check = (subjectId: string): Query => ({
  kind: 'check', entityType: 'organisation', entityId: 'dept', permission: 'manage_users', subjectType: 'user', subjectId,
})

describe('narrate', () => {
  it('explains an allowed check along the deciding branch only', () => {
    const s = narrate(check('kim'), { kind: 'check', allowed: true, explain: allowedTree }, exampleModel)
    expect(sentenceText(s)).toBe(
      'Yes. kim is user_manager of organisation:acme, so kim → manage_users on organisation:acme. ' +
        'organisation:acme is parent of organisation:dept, so kim → manage_users on organisation:dept.',
    )
  })

  it('explains a denied check by naming why every alternative failed', () => {
    const s = narrate(check('ben'), { kind: 'check', allowed: false, explain: deniedTree }, exampleModel)
    expect(sentenceText(s)).toBe(
      'No. ben is not user_manager of organisation:dept and organisation:dept has no parent, so ben cannot manage_users on organisation:dept.',
    )
  })

  it('tags segments so the UI can render chips', () => {
    const s = narrate(check('ben'), { kind: 'check', allowed: false, explain: deniedTree }, exampleModel)
    expect(s.filter((x) => x.kind === 'subject').map((x) => x.text)).toEqual(['ben', 'ben'])
    expect(s.filter((x) => x.kind === 'relation').map((x) => x.text)).toEqual(['user_manager', 'parent', 'manage_users'])
    expect(s.some((x) => x.kind === 'object' && x.text === 'organisation:dept')).toBe(true)
  })

  it('narrates lookups, empty lookups and errors', () => {
    const q: Query = { kind: 'lookupEntity', entityType: 'organisation', permission: 'manage_users', subjectType: 'user', subjectId: 'kim' }
    expect(sentenceText(narrate(q, { kind: 'lookupEntity', entityIds: ['acme', 'dept'] }, exampleModel))).toBe(
      'kim can manage_users on: organisation:acme, organisation:dept',
    )
    expect(sentenceText(narrate(q, { kind: 'lookupEntity', entityIds: [] }, exampleModel))).toBe('kim can manage_users on no organisation at all.')
    expect(sentenceText(narrate(q, { kind: 'error', message: 'boom' }, exampleModel))).toBe('Could not run this query: boom')
  })
})

type Fixture = { request: EvaluateRequest; response: EvaluateResponse }

/** Every answer of a fixture captured from the real engine (see src/test/fixtures/capture.test.ts). */
function answers(fixture: unknown, model: SchemaModel): string[] {
  const { request, response } = fixture as Fixture
  if (!response.ok) throw new Error('fixture holds a failed evaluation')
  return request.queries.map((q, i) => sentenceText(narrate(q, response.results[i]!, model)))
}

describe('narrate on real engine trees', () => {
  it('names the tuples and conditions behind every projects answer', () => {
    expect(answers(projectsFixture, projectsModel)).toEqual([
      'Yes. user:kim is admin of the org of project:apollo, so user:kim → delete on project:apollo.',
      'Yes. user:carl is member of team:north and every member of team:north is member of project:apollo, so user:carl → view on project:apollo.',
      'Yes. isActiveStatus holds on project:apollo and user:kim is admin of the org of project:apollo, so user:kim → edit on project:apollo.',
      'No. isActiveStatus does not hold on project:gemini, so user:kim cannot edit on project:gemini.',
      'Yes. user:ben is not banned of team:north, user:ben is member of team:north and user:ben is owner of team:north, so user:ben → negate_sibling_batch on team:north.',
      'No. user:dana is banned of team:north, so user:dana cannot negate_sibling_batch on team:north.',
      'Yes. user:carl is member of nested_group:inner, every member of nested_group:inner is member of nested_group:middle and ' +
        'every member of nested_group:middle is member of nested_group:outer, so user:carl → member on nested_group:outer.',
      'user:kim can edit on: project:apollo',
    ])
  })

  it('walks the organisation tree one clause per object', () => {
    expect(answers(organisationsFixture, exampleModel)).toEqual([
      'Yes. ben is user_manager of organisation:acme, so ben → manage_users on organisation:acme. ' +
        'organisation:acme is parent of organisation:dept, so ben → manage_users on organisation:dept.',
      'No. organisation:acme has no parent and carl is not user_manager of organisation:acme, so carl cannot manage_users on organisation:acme. ' +
        'carl is not user_manager of organisation:dept and carl cannot manage_users on parent organisation:acme, so carl cannot manage_users on organisation:dept.',
      'ben can manage_users on: organisation:acme, organisation:dept',
      'Yes. kim is content_manager of organisation:acme, so kim → manage_content on organisation:acme. ' +
        'organisation:acme is parent of organisation:dept, so kim → manage_content on organisation:dept.',
      'No. ben is not user_manager of organisation:dept, so ben cannot direct_manage_users on organisation:dept.',
      'No. kim is not content_manager of organisation:dept, so kim cannot direct_manage_content on organisation:dept.',
      'No. kim is not member of organisation:dept, so kim cannot direct_member on organisation:dept.',
      'Yes. kim is member of organisation:acme, so kim → is_member on organisation:acme. ' +
        'organisation:acme is parent of organisation:dept, so kim → is_member on organisation:dept.',
    ])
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

describe('colourMembers', () => {
  const kinds = (i: number) => {
    const { request, response } = projectsFixture as Fixture
    if (!response.ok) throw new Error('fixture should hold results')
    const s = colourMembers(narrate(request.queries[i]!, response.results[i]!, projectsModel), projectsModel)
    return s.filter((x) => x.kind !== 'text' && x.kind !== 'subject' && x.kind !== 'object').map((x) => `${x.text}:${x.kind}`)
  }

  it('colours permissions as permissions and relations as relations', () => {
    expect(kinds(0)).toEqual(['admin:relation', 'org:relation', 'delete:permission'])
  })

  it('leaves a function name alone and a check on a relation stays a relation', () => {
    expect(kinds(2)).toContain('isActiveStatus:relation')
    expect(kinds(6)).toContain('member:relation')
  })
})

describe('subjectRef', () => {
  it('drops the type when the schema has only one subject-only type', () => {
    expect(subjectRef(exampleModel, 'user', 'kim')).toBe('kim')
  })

  it('keeps it when two subject-only types could share an id', () => {
    expect(subjectRef(projectsModel, 'user', 'kim')).toBe('user:kim')
    expect(subjectRef(projectsModel, 'service_account', 'ci')).toBe('service_account:ci')
  })
})
