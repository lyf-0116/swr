import { OBJECT, isUndefined } from './shared'

const objectPrototypeToString = OBJECT.prototype.toString

type CodecState = {
  active: Map<object, number>
  completed: Map<object, string>
  nextReferenceId: number
}

type AnyFunction = (...args: any[]) => any

const functionIds = new WeakMap<AnyFunction, number>()
let functionIdSequence = 0
const objectIds = new WeakMap<object, number>()
let objectIdSequence = 0

const getTypeName = (value: unknown): string =>
  objectPrototypeToString.call(value)

const isTypeName = (value: unknown, typeName: string): boolean =>
  getTypeName(value) === `[object ${typeName}]`

const pad2 = (value: number): string => (value < 10 ? `0${value}` : `${value}`)

const formatLocalDay = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`

const encodeNumber = (value: number | bigint): string => {
  if (typeof value === 'bigint') return `number:${value.toString()}`
  if (Number.isNaN(value)) return 'number:NaN'
  if (value === Infinity) return 'number:+Infinity'
  if (value === -Infinity) return 'number:-Infinity'
  if (Object.is(value, -0)) return 'number:0'
  return `number:${String(value)}`
}

const numericStringPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const dateDayPattern = /^(\d{4})-(\d{2})-(\d{2})$/
const dateTimePattern =
  /^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/

const isValidCalendarDay = (value: string): boolean => {
  const match = dateDayPattern.exec(value)
  if (!match) return false

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false

  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

const encodeString = (value: string): string => {
  if (numericStringPattern.test(value)) {
    return encodeNumber(Number(value))
  }

  if (isValidCalendarDay(value)) {
    return `date-day:${value}`
  }

  if (dateTimePattern.test(value) && !Number.isNaN(Date.parse(value))) {
    return encodeDate(new Date(value))
  }

  return `string:${JSON.stringify(value)}`
}

const encodeDate = (date: Date): string => {
  if (Number.isNaN(date.getTime())) return 'date-invalid'

  if (
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0
  ) {
    return `date-day:${formatLocalDay(date)}`
  }

  return `date-instant:${date.toISOString()}`
}

const encodeFunction = (value: AnyFunction): string => {
  let id = functionIds.get(value)
  if (id === undefined) {
    id = ++functionIdSequence
    functionIds.set(value, id)
  }
  return `function:${id}`
}

const encodeIdentityObject = (value: object): string => {
  let id = objectIds.get(value)
  if (id === undefined) {
    id = ++objectIdSequence
    objectIds.set(value, id)
  }
  return `object-id:${id}`
}

const encodeBytes = (bytes: Uint8Array): string => {
  let result = 'bytes['
  for (let index = 0; index < bytes.length; index++) {
    result += `${bytes[index]},`
  }
  return `${result}]`
}

const encodeArray = (value: any[], state: CodecState): string => {
  let result = 'array['
  for (let index = 0; index < value.length; index++) {
    result += `${encodeValue(value[index], state)},`
  }
  return `${result}]`
}

const encodePlainObject = (
  value: Record<string, any>,
  state: CodecState
): string => {
  let result = 'object{'
  const keys = OBJECT.keys(value).sort()
  for (const key of keys) {
    const child = value[key]
    if (isUndefined(child)) continue
    result += `${JSON.stringify(key)}:${encodeValue(child, state)},`
  }
  return `${result}}`
}

const encodeMap = (value: Map<unknown, unknown>, state: CodecState): string => {
  const entries: Array<[string, string]> = []
  for (const [key, child] of value.entries()) {
    entries.push([encodeValue(key, state), encodeValue(child, state)])
  }
  entries.sort(([leftKey], [rightKey]) =>
    leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0
  )
  return `map{${entries.map(([key, child]) => `${key}=>${child}`).join(';')}}`
}

const encodeSet = (value: Set<unknown>, state: CodecState): string => {
  const values = [...value.values()]
    .map(child => encodeValue(child, state))
    .sort()
  return `set{${values.join(',')}}`
}

const encodeTypedArray = (value: ArrayBufferView): string => {
  if (isTypeName(value, 'DataView')) {
    const view = value as DataView
    return `dataview:${encodeBytes(
      new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
    )}`
  }

  const values = Array.from(value as unknown as ArrayLike<number | bigint>)
  return `typed:${getTypeName(value)}[${values.join(',')}]`
}

const encodeValue = (value: any, state: CodecState): string => {
  if (value === null) return 'null'

  const type = typeof value
  if (type === 'string') return encodeString(value)
  if (type === 'number' || type === 'bigint') return encodeNumber(value)
  if (type === 'boolean') return value ? 'boolean:true' : 'boolean:false'
  if (type === 'undefined') return 'undefined'
  if (type === 'symbol') return `symbol:${value.toString()}`
  if (type === 'function') return encodeFunction(value)

  const completed = state.completed.get(value)
  if (completed !== undefined) return completed

  const activeReference = state.active.get(value)
  if (activeReference !== undefined) return `cycle:${activeReference}`

  const referenceId = state.nextReferenceId++
  state.active.set(value, referenceId)

  let result: string
  if (Array.isArray(value)) {
    result = encodeArray(value, state)
  } else if (isTypeName(value, 'Date')) {
    result = encodeDate(value as Date)
  } else if (isTypeName(value, 'RegExp')) {
    const regexp = value as RegExp
    result = `regex:${JSON.stringify(regexp.source)}:${regexp.flags}`
  } else if (isTypeName(value, 'Map')) {
    result = encodeMap(value as Map<unknown, unknown>, state)
  } else if (isTypeName(value, 'Set')) {
    result = encodeSet(value as Set<unknown>, state)
  } else if (isTypeName(value, 'ArrayBuffer')) {
    result = `arraybuffer:${encodeBytes(new Uint8Array(value as ArrayBuffer))}`
  } else if (ArrayBuffer.isView(value)) {
    result = encodeTypedArray(value)
  } else if (isTypeName(value, 'Object')) {
    result = encodePlainObject(value as Record<string, any>, state)
  } else {
    result = encodeIdentityObject(value as object)
  }

  state.active.delete(value)
  state.completed.set(value, result)
  return result
}

export const stableHash = (arg: any): string =>
  encodeValue(arg, {
    active: new Map<object, number>(),
    completed: new Map<object, string>(),
    nextReferenceId: 0
  })
