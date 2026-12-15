export type LangError = { line: number; column: number; message: string }

export type ValueType = 'bool' | 'int' | 'string' | 'decimal'

export type Arg =
  | { kind: 'attribute'; name: string }
  | { kind: 'context'; name: string }
  | { kind: 'literal'; value: string | number | boolean }

export type Expr =
  | { kind: 'or'; children: Expr[] }
  | { kind: 'and'; children: Expr[] }
  | { kind: 'not'; child: Expr }
  | { kind: 'ref'; name: string }
  | { kind: 'walk'; via: string; target: string }
  | { kind: 'call'; fn: string; args: Arg[] }

export type RelationModel = {
  name: string
  line: number
  targets: { type: string; relation: string | null }[]
}
export type AttributeModel = { name: string; line: number; type: ValueType }
export type PermissionModel = { name: string; line: number; source: string; expr: Expr }
export type EntityModel = {
  name: string
  line: number
  relations: RelationModel[]
  attributes: AttributeModel[]
  permissions: PermissionModel[]
}
export type FunctionModel = {
  name: string
  line: number
  params: { name: string; type: ValueType }[]
  body: string
}
export type SchemaModel = { entities: EntityModel[]; functions: FunctionModel[] }

export type SchemaResponse = { ok: true; model: SchemaModel } | { ok: false; errors: LangError[] }

export type RelationTuple = {
  entityType: string
  entityId: string
  relation: string
  subjectType: string
  subjectId: string
  subjectRelation?: string
}
export type AttributeValue = string | number | boolean
export type AttributeTuple = {
  entityType: string
  entityId: string
  attribute: string
  value: AttributeValue
}

type Ctx = { context?: Record<string, unknown> }
export type Query =
  | ({ kind: 'check'; entityType: string; entityId: string; permission: string; subjectType: string; subjectId: string } & Ctx)
  | ({ kind: 'subjectPermission'; entityType: string; entityId: string; subjectType: string; subjectId: string } & Ctx)
  | ({ kind: 'lookupEntity'; entityType: string; permission: string; subjectType: string; subjectId: string } & Ctx)
  | ({ kind: 'lookupSubject'; entityType: string; entityId: string; permission: string; subjectType: string } & Ctx)

export type EvaluateRequest = {
  schema: string
  relations: RelationTuple[]
  attributes: AttributeTuple[]
  queries: Query[]
}

export type ExplainNode = {
  type: 'Permission' | 'Expression' | 'Relation' | 'TupleToUserSet' | 'Attribute' | 'Function' | 'FusedOp'
  name: string
  result: boolean
  detail: string | null
  entityType: string | null
  entityId: string | null
  subjectType: string | null
  subjectId: string | null
  children: ExplainNode[]
}

export type QueryResult =
  | { kind: 'check'; allowed: boolean; explain: ExplainNode }
  | { kind: 'subjectPermission'; permissions: Record<string, boolean> }
  | { kind: 'lookupEntity'; entityIds: string[] }
  | { kind: 'lookupSubject'; subjectIds: string[] }
  | { kind: 'error'; message: string }

export type EvaluateResponse =
  | { ok: true; results: QueryResult[] }
  | { ok: false; errors: LangError[] }
