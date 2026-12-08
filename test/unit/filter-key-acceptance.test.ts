import fs from 'fs'
import { unstable_serialize } from 'swr'
import { stableHash } from 'swr/_internal'

type EquivalenceGroup = {
  name: string
  members: unknown[]
}

const pad2 = (value: number): string => (value < 10 ? `0${value}` : `${value}`)

const dayFor = (index: number): string => {
  const year = 2020 + (index % 6)
  const month = 1 + (index % 12)
  const day = 1 + (index % 27)
  return `${year}-${pad2(month)}-${pad2(day)}`
}

const statuses = ['open', 'closed', 'draft']

const groups: EquivalenceGroup[] = []
const addGroup = (name: string, ...members: unknown[]): void => {
  groups.push({ name, members })
}

for (let index = 0; index < 120; index++) {
  const numericValue = index * 7 + (index % 3) / 10
  addGroup(
    `url-numeric-${index}`,
    { page: numericValue },
    {
      page: String(numericValue)
    }
  )
}

for (let index = 0; index < 80; index++) {
  const year = 2020 + (index % 7)
  const month = 1 + (index % 12)
  const day = 1 + (index % 28)
  addGroup(
    `date-day-${index}`,
    { date: new Date(year, month - 1, day) },
    {
      date: `${year}-${pad2(month)}-${pad2(day)}`
    }
  )
}

for (let index = 0; index < 40; index++) {
  const timestamp = Date.UTC(
    2024,
    index % 12,
    1 + (index % 27),
    index % 24,
    index % 60,
    index % 60,
    index % 1000
  )
  const isoString = new Date(timestamp).toISOString()
  addGroup(
    `date-instant-${index}`,
    { date: new Date(timestamp) },
    {
      date: isoString
    }
  )
}

for (let index = 0; index < 60; index++) {
  const base = {
    id: index,
    label: `filter-${index}`,
    nested: { value: index }
  }
  const withUnselected = {
    ...base,
    status: undefined,
    nested: { ...base.nested, missing: undefined }
  }
  const withoutField = {
    ...base,
    nested: { ...base.nested }
  }
  addGroup(`unselected-or-absent-${index}`, withUnselected, withoutField)
}

const orderedKeys = ['id', 'status', 'page', 'date', 'keyword']
const valueForKey = (key: string, index: number): unknown => {
  if (key === 'id') return index
  if (key === 'page') return index % 20
  if (key === 'date') return dayFor(index)
  if (key === 'status') return statuses[index % statuses.length]
  return `keyword-${index % 11}`
}

for (let index = 0; index < 120; index++) {
  const keys = orderedKeys.slice(0, 2 + (index % 4))
  const ascending: Record<string, unknown> = {}
  const descending: Record<string, unknown> = {}
  for (const key of keys) ascending[key] = valueForKey(key, index)
  for (const key of [...keys].reverse()) {
    descending[key] = valueForKey(key, index)
  }
  addGroup(`object-key-order-${index}`, ascending, descending)
}

const makeArrayKey = (index: number): unknown[] => [
  index,
  { id: index, name: `item-${index}` },
  ['a', index % 3, true, null]
]

for (let index = 0; index < 80; index++) {
  addGroup(
    `array-cross-instance-${index}`,
    makeArrayKey(index),
    makeArrayKey(index)
  )
}

const makeMapEntries = (
  index: number,
  reverse: boolean
): Array<[string, unknown]> => {
  const entries: Array<[string, unknown]> = [
    ['page', index % 50],
    ['status', statuses[index % statuses.length]],
    ['date', dayFor(index)],
    ['meta', { index, enabled: index % 2 === 0 }],
    ['tags', [`tag-${index % 4}`, `tag-${(index + 1) % 4}`]]
  ]
  return reverse ? [...entries].reverse() : entries
}

for (let index = 0; index < 100; index++) {
  addGroup(
    `map-structural-${index}`,
    new Map(makeMapEntries(index, false)),
    new Map(makeMapEntries(index, true))
  )
}

const makeSetValues = (index: number, reverse: boolean): unknown[] => {
  const values = [
    index,
    `set-tag-${index % 7}`,
    { id: index, active: index % 2 === 0 },
    `set-label-${index}`
  ]
  return reverse ? [...values].reverse() : values
}

for (let index = 0; index < 60; index++) {
  addGroup(
    `set-structural-${index}`,
    new Set(makeSetValues(index, false)),
    new Set(makeSetValues(index, true))
  )
}

for (let index = 0; index < 120; index++) {
  const year = 2020 + (index % 6)
  const month = 1 + (index % 12)
  const day = 1 + (index % 27)
  const dayString = `${year}-${pad2(month)}-${pad2(day)}`

  const urlSide = {
    page: String(index % 50),
    size: String(10 + (index % 20)),
    status: statuses[index % statuses.length],
    date: dayString,
    keyword: `search-${index % 11}`,
    tags: [`a-${index % 3}`, `b-${index % 3}`],
    filters: new Map<string, unknown>([
      ['page', String(index % 5)],
      ['active', index % 2 === 0]
    ])
  }
  const stateSide = {
    page: index % 50,
    size: 10 + (index % 20),
    status: statuses[index % statuses.length],
    date: new Date(year, month - 1, day),
    keyword: `search-${index % 11}`,
    tags: [`a-${index % 3}`, `b-${index % 3}`],
    filters: new Map<string, unknown>([
      ['page', index % 5],
      ['active', index % 2 === 0]
    ])
  }
  addGroup(`mixed-url-filter-${index}`, urlSide, stateSide)
}

const makeCircularObject = (index: number): Record<string, any> => {
  const root: Record<string, any> = { id: index, kind: 'object' }
  const child: Record<string, any> = { id: index + 1, parent: root }
  root.child = child
  root.list = [{ value: index }, child]
  child.self = child
  return root
}

const makeCircularArray = (index: number): any[] => {
  const root: any[] = [index, { id: index }]
  root.push(root)
  const child = { root }
  root[1].child = child
  return root
}

for (let index = 0; index < 20; index++) {
  if (index % 2 === 0) {
    addGroup(
      `circular-object-${index}`,
      makeCircularObject(index),
      makeCircularObject(index)
    )
  } else {
    addGroup(
      `circular-array-${index}`,
      makeCircularArray(index),
      makeCircularArray(index)
    )
  }
}

describe('filter key equivalence classes', () => {
  it('builds exactly 800 recorded equivalence groups', () => {
    expect(groups).toHaveLength(800)
  })

  it('assigns one printable key to every equivalent member', () => {
    const failures: string[] = []
    const report: Array<{ index: number; name: string; key: string }> = []

    groups.forEach((group, index) => {
      const keys = group.members.map(member => stableHash(member))
      const recomputedKeys = group.members.map(member => stableHash(member))
      const key = keys[0]

      report.push({ index, name: group.name, key })

      if (new Set(keys).size !== 1) {
        failures.push(`${group.name}: divergent keys ${JSON.stringify(keys)}`)
      }
      if (
        keys.some(
          value => typeof value !== 'string' || !/^[\x20-\x7E]+$/.test(value)
        )
      ) {
        failures.push(`${group.name}: key is not a printable ASCII string`)
      }
      if (JSON.stringify(keys) !== JSON.stringify(recomputedKeys)) {
        failures.push(`${group.name}: repeated computation changed the key`)
      }

      for (const member of group.members) {
        if (member !== null && typeof member === 'object') {
          const publicKey = unstable_serialize(member as any)
          if (publicKey !== key) {
            failures.push(
              `${group.name}: unstable_serialize returned ${JSON.stringify(publicKey)} while stableHash returned ${JSON.stringify(key)}`
            )
          }
        }
      }
    })

    if (process.env.FILTER_KEY_REPORT === '1') {
      fs.mkdirSync('artifacts', { recursive: true })
      fs.writeFileSync(
        'artifacts/filter-key-report.json',
        JSON.stringify(report, null, 2)
      )
    }

    expect(failures).toEqual([])
  })

  it('changes the key after mutating the same filter instance', () => {
    for (let index = 0; index < 80; index++) {
      const filter: Record<string, any> = {
        page: index % 20,
        status: statuses[index % statuses.length],
        date: dayFor(index),
        nested: { count: index, tags: [`tag-${index}`] },
        map: new Map([['x', index]])
      }
      const beforeMutation = stableHash(filter)

      filter.page = (index % 20) + 1
      filter.status = statuses[(index + 1) % statuses.length]
      filter.nested.count += 1
      filter.map.set('y', index)

      const afterMutation = stableHash(filter)
      expect(afterMutation).not.toBe(beforeMutation)
      const rebuilt: Record<string, any> = {
        page: (index % 20) + 1,
        status: statuses[(index + 1) % statuses.length],
        date: dayFor(index),
        nested: { count: index + 1, tags: [`tag-${index}`] },
        map: new Map([
          ['x', index],
          ['y', index]
        ])
      }
      expect(stableHash(rebuilt)).toBe(afterMutation)
    }
  })

  it('keeps function-bearing and cyclic parameters stable without identity collisions', () => {
    const sharedFunction = () => {}
    const withFunction = {
      fetcher: sharedFunction,
      filter: { page: 1 }
    }
    const firstKey = stableHash(withFunction)
    expect(stableHash(withFunction)).toBe(firstKey)
    expect(firstKey).toContain('function:')

    const otherFunction = { fetcher: () => {}, filter: { page: 1 } }
    expect(stableHash(otherFunction)).not.toBe(firstKey)

    const cyclic: any = { name: 'cyclic' }
    cyclic.self = cyclic
    expect(stableHash(cyclic)).toBe(stableHash(cyclic))
    expect(stableHash(cyclic)).toContain('cycle:0')
  })
})
