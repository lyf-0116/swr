/**
 * @jest-environment @edge-runtime/jest-environment
 */
import {
  stableHash as hash,
  serialize,
  normalize,
  mergeConfigs
} from 'swr/_internal'

describe('Utils', () => {
  it('should normalize arguments correctly', async () => {
    const fetcher = () => {}
    const opts = { revalidateOnFocus: false }

    expect(normalize(['key'])).toEqual(['key', null, {}])
    expect(normalize(['key', null])).toEqual(['key', null, {}])
    expect(normalize(['key', fetcher])).toEqual(['key', fetcher, {}])
    expect(normalize(['key', opts])).toEqual(['key', null, opts])
    expect(normalize(['key', null, opts])).toEqual(['key', null, opts])
    expect(normalize(['key', fetcher, opts])).toEqual(['key', fetcher, opts])
  })

  it('should encode primitive and nested keys canonically', () => {
    expect(serialize([])[0]).toEqual('')

    expect(hash(['key'])).toBe('array[string:"key",]')
    expect(hash([1])).toBe('array[number:1,]')
    expect(hash(['false'])).toBe('array[string:"false",]')
    expect(hash([false])).toBe('array[boolean:false,]')
    expect(hash([true])).toBe('array[boolean:true,]')
    expect(hash([null])).toBe('array[null,]')
    expect(hash(['null'])).toBe('array[string:"null",]')
    expect(hash([undefined])).toBe('array[undefined,]')
    expect(hash([NaN])).toBe('array[number:NaN,]')
    expect(hash([Infinity])).toBe('array[number:+Infinity,]')
    expect(hash([''])).toBe('array[string:"",]')
    expect(hash(['","', 1])).not.toEqual(hash(['', '', 1]))

    expect(hash([BigInt(1)])).toBe(hash([1]))

    const date = new Date(1234)
    expect(hash([date])).toBe(hash([new Date(1234)]))
    expect(hash([/regex/])).toBe('array[regex:"regex":,]')
    expect(hash([Symbol('key')])).toBe(hash([Symbol.for('key')]))

    expect(hash([new Set([1, 2])])).toBe(hash([new Set([2, 1])]))
    expect(hash([new Map([['a', 1]])])).toBe(hash([new Map([['a', 1]])]))
    expect(hash([new ArrayBuffer(0)])).toBe(hash([new ArrayBuffer(0)]))

    expect(hash([{ x: 1 }])).toBe('array[object{"x":number:1,},]')
    expect(hash([{ '': 1 }])).toBe('array[object{"":number:1,},]')
    expect(hash([{ x: { y: 2 } }])).toBe(
      'array[object{"x":object{"y":number:2,},},]'
    )
    expect(hash([[]])).toBe('array[array[],]')
    expect(hash([[[]]])).not.toBe(hash([[], []]))

    const circularObject: any = {}
    circularObject.o = circularObject
    expect(hash([circularObject])).toBe(hash([circularObject]))
    expect(hash([circularObject])).not.toEqual(hash([{}]))

    const circularArray: any = []
    circularArray.push(circularArray)
    expect(hash([circularArray])).toBe(hash([circularArray]))
    expect(hash([circularArray])).not.toEqual(hash([[]]))

    const linkedObject: any = {}
    const linkedArray: any = [linkedObject]
    linkedObject.a = linkedArray
    expect(hash([linkedObject])).toBe(hash([linkedObject]))

    expect(hash([() => {}])).toMatch(/^array\[function:\d+,\]$/)
    expect(hash([class {}])).toMatch(/^array\[function:\d+,\]$/)
  })

  it('should align URL-derived equivalent filter values and react to mutation', () => {
    expect(hash({ page: '123' })).toBe(hash({ page: 123 }))
    expect(hash({ limit: '10.5' })).toBe(hash({ limit: 10.5 }))
    expect(hash({ date: new Date(2026, 11, 9) })).toBe(
      hash({ date: '2026-12-09' })
    )
    expect(hash({ status: undefined, page: 1 })).toBe(hash({ page: 1 }))
    expect(
      hash(
        new Map([
          ['page', '1'],
          ['status', 'open']
        ])
      )
    ).toBe(
      hash(
        new Map<string, unknown>([
          ['status', 'open'],
          ['page', 1]
        ])
      )
    )
    expect(hash({ a: 1, b: { c: 2, d: 3 } })).toBe(
      hash({ b: { d: 3, c: 2 }, a: 1 })
    )

    const filter: any = {
      page: '1',
      status: 'open',
      date: '2026-12-09'
    }
    const beforeMutation = hash(filter)
    filter.status = 'closed'
    filter.page = 2

    expect(hash(filter)).not.toBe(beforeMutation)
    expect(hash({ ...filter })).toBe(hash(filter))
  })

  it('should generate stable keys for repeated calls and shared references', () => {
    const f = () => {}
    expect(hash([f])).toEqual(hash([f]))
    expect(hash([() => {}])).not.toEqual(hash([() => {}]))

    expect(hash([{ x: 1, y: 2, z: undefined }])).toBe(
      hash([{ z: undefined, y: 2, x: 1 }])
    )
    expect(hash([{ x: 1, y: { a: 1, b: 2 }, z: undefined }])).toBe(
      hash([{ y: { b: 2, a: 1 }, x: 1 }])
    )

    const shared = { value: 1 }
    expect(hash({ first: shared, second: shared })).toBe(
      hash({ first: shared, second: shared })
    )
  })

  it('should correctly merge configs', async () => {
    const a: any = { a: 1 },
      b: any = { b: 1 }

    expect(mergeConfigs({ use: [a] }, { use: [b] })).toEqual({
      use: [a, b]
    })
    expect(mergeConfigs({ fallback: a }, { fallback: b })).toEqual({
      fallback: { a: 1, b: 1 }
    })
    expect(
      mergeConfigs({ cacheData: { a: 1, b: 1 } }, { cacheData: { a: 2, c: 2 } })
    ).toEqual({
      cacheData: { a: 2, b: 1, c: 2 }
    })
  })
})
