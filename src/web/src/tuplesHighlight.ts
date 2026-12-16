import { Decoration, MatchDecorator, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view'
import { NODE_KINDS, SUBJECT_COLOR } from './domain/nodeKinds'

const mark = (color: string) => Decoration.mark({ attributes: { style: `color: ${color}` } })
const OBJECT = mark(NODE_KINDS.entity.color)
const RELATION = mark(NODE_KINDS.relation.color)
const ATTRIBUTE = mark(NODE_KINDS.attribute.color)
const SUBJECT = mark(SUBJECT_COLOR)
const PUNCTUATION = mark('#6b7280')

/**
 * One tuple per line, in the format tuples.ts parses: `object#relation@subject` (the subject may be a userset,
 * `team:north#member`) or `object$attribute = value`. Groups: 1 object, 2 #, 3 relation, 4 @, 5 subject,
 * 6 $, 7 attribute, 8 =.
 */
const TUPLE = /^[ \t]*([^#$\s/][^#$\s]*)(?:(#)([^@\s]+)(@)(\S+)|(\$)([^=\s]+)[ \t]*(=))/dgm

const COLOURS: Record<number, Decoration> = { 1: OBJECT, 2: PUNCTUATION, 3: RELATION, 4: PUNCTUATION, 5: SUBJECT, 6: PUNCTUATION, 7: ATTRIBUTE, 8: PUNCTUATION }

const decorator = new MatchDecorator({
  regexp: TUPLE,
  decorate: (add, from, _to, match) => {
    const start = match.index
    for (const [group, deco] of Object.entries(COLOURS)) {
      const span = match.indices?.[Number(group)]
      if (span) add(from + span[0] - start, from + span[1] - start, deco)
    }
  },
})

/** Colours each part of a tuple line the way the legend colours it: objects, relations, subjects, attributes. */
export const tupleHighlighting = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = decorator.createDeco(view)
    }
    update(u: ViewUpdate) {
      this.decorations = decorator.updateDeco(u, this.decorations)
    }
  },
  { decorations: (v) => v.decorations },
)
