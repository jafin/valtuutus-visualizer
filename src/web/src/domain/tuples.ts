import type { AttributeTuple, AttributeValue, RelationTuple } from '../api/contract'

export type TupleError = { line: number; message: string }
export type ParsedTuples = {
  relations: RelationTuple[]
  attributes: AttributeTuple[]
  errors: TupleError[]
  /** 1-based source line of each parsed tuple, parallel to relations / attributes. */
  relationLines: number[]
  attributeLines: number[]
}

const ID = '[^\\s#@$:=]+'
const RELATION_RE = new RegExp(`^(${ID}):(${ID})#(${ID})@(${ID}):(${ID})(?:#(${ID}))?$`)
const ATTRIBUTE_RE = new RegExp(`^(${ID}):(${ID})\\$(${ID})\\s*=\\s*(.+)$`)

export function parseTuples(text: string): ParsedTuples {
  const out: ParsedTuples = { relations: [], attributes: [], errors: [], relationLines: [], attributeLines: [] }
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1
    const s = raw.trim()
    if (s === '' || s.startsWith('//')) return

    const rel = RELATION_RE.exec(s)
    if (rel) {
      const [, entityType, entityId, relation, subjectType, subjectId, subjectRelation] = rel
      out.relations.push({
        entityType: entityType!, entityId: entityId!, relation: relation!,
        subjectType: subjectType!, subjectId: subjectId!,
        ...(subjectRelation ? { subjectRelation } : {}),
      })
      out.relationLines.push(line)
      return
    }

    const attr = ATTRIBUTE_RE.exec(s)
    if (attr) {
      const value = parseValue(attr[4]!.trim())
      if (value === undefined) {
        out.errors.push({ line, message: `Attribute value must be a JSON string, number or boolean: ${attr[4]}` })
        return
      }
      out.attributes.push({ entityType: attr[1]!, entityId: attr[2]!, attribute: attr[3]!, value })
      out.attributeLines.push(line)
      return
    }

    out.errors.push({ line, message: 'Expected type:id#relation@type:id or type:id$attribute = value' })
  })
  return out
}

function parseValue(s: string): AttributeValue | undefined {
  try {
    const v: unknown = JSON.parse(s)
    return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : undefined
  } catch {
    return undefined
  }
}

export function formatRelation(t: RelationTuple): string {
  const sub = `${t.subjectType}:${t.subjectId}${t.subjectRelation ? `#${t.subjectRelation}` : ''}`
  return `${t.entityType}:${t.entityId}#${t.relation}@${sub}`
}

export function formatAttribute(t: AttributeTuple): string {
  return `${t.entityType}:${t.entityId}$${t.attribute} = ${JSON.stringify(t.value)}`
}

export function formatTuples(relations: RelationTuple[], attributes: AttributeTuple[]): string {
  return [...relations.map(formatRelation), ...attributes.map(formatAttribute)].join('\n')
}
