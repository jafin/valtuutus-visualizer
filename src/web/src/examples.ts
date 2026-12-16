import type { Query } from './api/contract'
import exampleSchema from './example.vtt?raw'
import projectsSchema from './projects.vtt?raw'

/** `tuples` and `queries` are optional: without them the demo is generated from the parsed schema. */
export type Example = {
  id: string
  name: string
  description: string
  schema: string
  tuples?: string
  queries?: Query[]
}

const check = (entityType: string, entityId: string, permission: string, subjectId: string, subjectType = 'user'): Query => ({
  kind: 'check', entityType, entityId, permission, subjectType, subjectId,
})

const projectsTuples = `organization:acme#admin@user:tod
organization:acme#member@user:steve
organization:acme#bot@service_account:ci

team:north#org@organization:acme
team:north#owner@user:steve
team:north#owner@user:dana
team:north#member@user:steve
team:north#member@user:dana
team:north#member@user:luke
team:north#banned@user:dana
team:north$active = true

project:apollo#org@organization:acme
project:apollo#team@team:north
project:apollo#member@team:north#member
project:apollo$public = true
project:apollo$status = 1

project:gemini#org@organization:acme
project:gemini#team@team:north
project:gemini$public = false
project:gemini$status = 2

group:eng#member@user:luke
project:apollo#reviewers@group:eng#member
folder:docs#owner@group:eng#member
folder:docs#editor@group:eng#member

nested_group:inner#member@user:luke
nested_group:middle#member@nested_group:inner#member
nested_group:outer#member@nested_group:middle#member
`

export const examples: readonly Example[] = [
  {
    id: 'organisations',
    name: 'Organisations (tree)',
    description: 'Organisations arranged in a tree. Permissions cascade from a parent to its descendants.',
    schema: exampleSchema,
  },
  {
    id: 'projects',
    name: 'Projects, teams and groups',
    description: 'Usersets, attributes feeding fns, not(), and a nested group, all answered by the real engine.',
    schema: projectsSchema,
    tuples: projectsTuples,
    queries: [
      check('project', 'apollo', 'delete', 'tod'),
      check('project', 'apollo', 'view', 'luke'),
      check('project', 'apollo', 'edit', 'tod'),
      check('project', 'gemini', 'edit', 'tod'),
      check('team', 'north', 'negate_sibling_batch', 'steve'),
      check('team', 'north', 'negate_sibling_batch', 'dana'),
      check('nested_group', 'outer', 'member', 'luke'),
      { kind: 'lookupEntity', entityType: 'project', permission: 'edit', subjectType: 'user', subjectId: 'tod' },
    ],
  },
]

export const defaultExample = examples[0]!

export const findExample = (id: string | null): Example | undefined => examples.find((e) => e.id === id)

export const CUSTOM = 'custom'

/** What the picker shows: the chosen example while its schema is untouched, otherwise custom. */
export function pickerValue(selectedId: string | null, schema: string): string {
  const ex = findExample(selectedId)
  return ex && ex.schema === schema ? ex.id : CUSTOM
}
