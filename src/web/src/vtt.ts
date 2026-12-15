import { StreamLanguage } from '@codemirror/language'

const KEYWORDS = new Set(['entity', 'relation', 'permission', 'attribute', 'function', 'and', 'or', 'not'])
const TYPES = new Set(['bool', 'int', 'string', 'decimal'])

export const vttLanguage = StreamLanguage.define<null>({
  token(stream) {
    if (stream.eatSpace()) return null
    if (stream.match('//')) {
      stream.skipToEnd()
      return 'comment'
    }
    if (stream.match(':=') || stream.match(/^[@#.]/)) return 'operator'
    if (stream.match(/^"[^"]*"/) || stream.match(/^\d+(\.\d+)?/)) return 'string'
    if (stream.match(/^[A-Za-z_][\w]*/)) {
      const w = stream.current()
      if (KEYWORDS.has(w)) return 'keyword'
      if (TYPES.has(w)) return 'typeName'
      return 'variableName'
    }
    stream.next()
    return null
  },
})
