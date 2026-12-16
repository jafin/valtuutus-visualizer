import type { ExplainNode, PermissionModel, SchemaModel } from '../api/contract'

const perm = (name: string, line: number, source: string, expr: PermissionModel['expr']): PermissionModel => ({ name, line, source, expr })
const ref = (name: string) => ({ kind: 'ref' as const, name })
const walk = (via: string, target: string) => ({ kind: 'walk' as const, via, target })

export const exampleModel: SchemaModel = {
  functions: [],
  entities: [
    { name: 'user', line: 13, relations: [], attributes: [], permissions: [] },
    {
      name: 'organisation',
      line: 15,
      relations: [
        { name: 'parent', line: 16, targets: [{ type: 'organisation', relation: null }] },
        { name: 'member', line: 17, targets: [{ type: 'user', relation: null }] },
        { name: 'user_manager', line: 18, targets: [{ type: 'user', relation: null }] },
        { name: 'content_manager', line: 19, targets: [{ type: 'user', relation: null }] },
      ],
      attributes: [],
      permissions: [
        perm('manage_users', 25, 'user_manager or parent.manage_users', { kind: 'or', children: [ref('user_manager'), walk('parent', 'manage_users')] }),
        perm('manage_content', 26, 'content_manager or parent.manage_content', { kind: 'or', children: [ref('content_manager'), walk('parent', 'manage_content')] }),
        perm('direct_manage_users', 31, 'user_manager', ref('user_manager')),
        perm('direct_manage_content', 32, 'content_manager', ref('content_manager')),
        perm('direct_member', 33, 'member', ref('member')),
        perm('is_member', 39, 'member or parent.is_member', { kind: 'or', children: [ref('member'), walk('parent', 'is_member')] }),
      ],
    },
  ],
}

export const exampleTuples = `organisation:acme#user_manager@user:tod
organisation:dept#parent@organisation:acme`

const node = (n: Partial<ExplainNode> & Pick<ExplainNode, 'type' | 'name' | 'result'>): ExplainNode => ({
  detail: null, entityType: null, entityId: null, subjectType: 'user', subjectId: 'tod', children: [], ...n,
})

const permOn = (id: string, result: boolean, children: ExplainNode[]) =>
  node({ type: 'Permission', name: 'manage_users', result, entityType: 'organisation', entityId: id, children })

export const allowedTree: ExplainNode = permOn('dept', true, [
  node({
    type: 'Expression', name: 'or', result: true, entityType: 'organisation', entityId: 'dept',
    children: [
      node({ type: 'Relation', name: 'user_manager', result: false, detail: 'no matching tuple', entityType: 'organisation', entityId: 'dept' }),
      node({
        type: 'TupleToUserSet', name: 'parent.manage_users', result: true, entityType: 'organisation', entityId: 'dept',
        children: [
          permOn('acme', true, [
            node({
              type: 'Expression', name: 'or', result: true, entityType: 'organisation', entityId: 'acme',
              children: [
                node({ type: 'Relation', name: 'user_manager', result: true, detail: 'direct tuple', entityType: 'organisation', entityId: 'acme' }),
                node({ type: 'TupleToUserSet', name: 'parent.manage_users', result: false, detail: 'skipped (evaluation stopped after a success)', entityType: 'organisation', entityId: 'acme' }),
              ],
            }),
          ]),
        ],
      }),
    ],
  }),
])

export const deniedTree: ExplainNode = permOn('dept', false, [
  node({
    type: 'Expression', name: 'or', result: false, subjectId: 'steve', entityType: 'organisation', entityId: 'dept',
    children: [
      node({ type: 'Relation', name: 'user_manager', result: false, subjectId: 'steve', detail: 'no matching tuple', entityType: 'organisation', entityId: 'dept' }),
      node({ type: 'TupleToUserSet', name: 'parent.manage_users', result: false, subjectId: 'steve', detail: 'no matching tuples', entityType: 'organisation', entityId: 'dept' }),
    ],
  }),
])
