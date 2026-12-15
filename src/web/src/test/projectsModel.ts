import type { Arg, Expr, SchemaModel } from '../api/contract'

const ref = (name: string): Expr => ({ kind: 'ref', name })
const walk = (via: string, target: string): Expr => ({ kind: 'walk', via, target })
const or = (...children: Expr[]): Expr => ({ kind: 'or', children })
const and = (...children: Expr[]): Expr => ({ kind: 'and', children })
const not = (child: Expr): Expr => ({ kind: 'not', child })
const call = (fn: string, ...args: Arg[]): Expr => ({ kind: 'call', fn, args })
const attr = (name: string): Arg => ({ kind: 'attribute', name })
const perm = (name: string, source: string, expr: Expr) => ({ name, line: 0, source, expr })
const rel = (name: string, ...targets: [string, string | null][]) => ({ name, line: 0, targets: targets.map(([type, relation]) => ({ type, relation })) })
const entity = (name: string, parts: Partial<SchemaModel['entities'][number]> = {}): SchemaModel['entities'][number] =>
  ({ name, line: 0, relations: [], attributes: [], permissions: [], ...parts })

/** Hand-mirrored from src/projects.vtt; examples.test.ts checks the names stay in step. */
export const projectsModel: SchemaModel = {
  functions: [
    { name: 'isActiveStatus', line: 0, params: [{ name: 'status', type: 'int' }], body: 'status == 1' },
    { name: 'isActive', line: 0, params: [{ name: 'active', type: 'bool' }], body: 'active == true' },
  ],
  entities: [
    entity('user'),
    entity('service_account'),
    entity('organization', {
      relations: [rel('admin', ['user', null]), rel('member', ['user', null]), rel('bot', ['service_account', null])],
      permissions: [perm('access', 'admin or bot', or(ref('admin'), ref('bot')))],
    }),
    entity('team', {
      relations: [rel('owner', ['user', null]), rel('member', ['user', null]), rel('banned', ['user', null]), rel('org', ['organization', null])],
      attributes: [{ name: 'active', line: 0, type: 'bool' }],
      permissions: [
        perm('edit', 'org.admin or owner', or(walk('org', 'admin'), ref('owner'))),
        perm('delete', 'org.admin or owner', or(walk('org', 'admin'), ref('owner'))),
        perm('invite', 'org.admin and (owner or member)', and(walk('org', 'admin'), or(ref('owner'), ref('member')))),
        perm('remove_user', 'owner', ref('owner')),
        perm('constrained_sibling_batch', 'isActive(active) and owner and member', and(call('isActive', attr('active')), ref('owner'), ref('member'))),
        perm('negate_sibling_batch', 'owner and member and not(banned)', and(ref('owner'), ref('member'), not(ref('banned')))),
      ],
    }),
    entity('group', {
      relations: [rel('member', ['user', null])],
      permissions: [perm('access', 'member', ref('member'))],
    }),
    entity('project', {
      relations: [
        rel('org', ['organization', null]),
        rel('team', ['team', null]),
        rel('member', ['team', 'member'], ['user', null]),
        rel('reviewers', ['team', 'member'], ['group', 'member']),
      ],
      attributes: [{ name: 'public', line: 0, type: 'bool' }, { name: 'status', line: 0, type: 'int' }],
      permissions: [
        perm('view', 'org.admin or member or (public and org.member)', or(walk('org', 'admin'), ref('member'), and(ref('public'), walk('org', 'member')))),
        perm('edit', '(org.admin or team.member) and isActiveStatus(status)', and(or(walk('org', 'admin'), walk('team', 'member')), call('isActiveStatus', attr('status')))),
        perm('delete', 'org.admin or team.owner', or(walk('org', 'admin'), walk('team', 'owner'))),
        perm('cache_test', '(org.admin or team.owner) and (org.admin or member)', and(or(walk('org', 'admin'), walk('team', 'owner')), or(walk('org', 'admin'), ref('member')))),
      ],
    }),
    entity('folder', {
      relations: [rel('owner', ['group', 'member']), rel('editor', ['group', 'member'])],
      permissions: [perm('view', 'owner or editor', or(ref('owner'), ref('editor'))), perm('admin', 'owner and editor', and(ref('owner'), ref('editor')))],
    }),
    entity('nested_group', { relations: [rel('member', ['user', null], ['nested_group', 'member'])] }),
  ],
}
