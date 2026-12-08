import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import useSWR, { SWRConfig, useSWRConfig } from 'swr'
import { unstable_serialize } from 'swr'
import { sleep } from './utils'

describe('useSWR filter keys', () => {
  it('keeps hook, bound refresh, and config mutate on the same key', async () => {
    const filters: any = {
      page: '1',
      status: 'open',
      date: '2026-12-09'
    }
    const initialKey = unstable_serialize(filters)
    const requestKeys: string[] = []
    const fetcher = jest.fn(async (key: any) => {
      requestKeys.push(unstable_serialize(key))
      await sleep(8)
      return `row-${key.page}-${key.status}-${key.date}`
    })
    const cache = new Map()

    function Page() {
      const [, setTick] = useState(0)
      const { data, mutate: boundMutate } = useSWR(filters, fetcher, {
        dedupingInterval: 0,
        revalidateOnFocus: false
      })
      const { mutate: configMutate } = useSWRConfig()

      const applyDrawerChanges = () => {
        filters.page = 2
        filters.status = 'closed'
        filters.date = '2026-12-10'
        setTick(tick => tick + 1)
      }

      return (
        <div>
          <div data-testid="row">{data ?? 'loading'}</div>
          <button onClick={() => boundMutate()}>bound-refresh</button>
          <button onClick={() => configMutate(filters)}>config-refresh</button>
          <button onClick={applyDrawerChanges}>apply-drawer</button>
        </div>
      )
    }

    render(
      <SWRConfig
        value={{
          provider: () => cache,
          dedupingInterval: 0,
          revalidateOnFocus: false
        }}
      >
        <Page />
      </SWRConfig>
    )

    await screen.findByText('row-1-open-2026-12-09')
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
    expect(requestKeys[0]).toBe(initialKey)
    expect([...cache.keys()]).toContain(initialKey)

    fireEvent.click(screen.getByText('bound-refresh'))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
    expect(requestKeys[1]).toBe(initialKey)
    await screen.findByText('row-1-open-2026-12-09')

    fireEvent.click(screen.getByText('config-refresh'))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3))
    expect(requestKeys[2]).toBe(initialKey)

    fireEvent.click(screen.getByText('apply-drawer'))
    await screen.findByText('row-2-closed-2026-12-10')
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4))

    const changedKey = unstable_serialize(filters)
    expect(changedKey).not.toBe(initialKey)
    expect(requestKeys[3]).toBe(changedKey)
    expect([...cache.keys()]).toContain(changedKey)

    fireEvent.click(screen.getByText('bound-refresh'))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(5))
    expect(requestKeys[4]).toBe(changedKey)

    expect(requestKeys.slice(0, 3)).toEqual([
      initialKey,
      initialKey,
      initialKey
    ])
    expect(requestKeys.slice(3)).toEqual([changedKey, changedKey])
  })

  it('deduplicates equal Map filters created in different instances and remounts', async () => {
    const fetcher = jest.fn(async () => {
      await sleep(20)
      return 'map-row'
    })
    const cache = new Map()
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <SWRConfig
        value={{
          provider: () => cache,
          dedupingInterval: 10_000,
          revalidateOnFocus: false
        }}
      >
        {children}
      </SWRConfig>
    )

    function MapPage({
      mapKey,
      testId
    }: {
      mapKey: Map<string, unknown>
      testId: string
    }) {
      const { data } = useSWR(mapKey, fetcher)
      return <div data-testid={testId}>{data ?? 'loading'}</div>
    }

    const mapA = new Map<string, unknown>([
      ['page', '1'],
      ['date', '2026-12-09']
    ])
    const mapB = new Map<string, unknown>([
      ['date', '2026-12-09'],
      ['page', 1]
    ])

    expect(unstable_serialize(mapA)).toBe(unstable_serialize(mapB))

    const { rerender } = render(
      <Wrapper>
        <MapPage mapKey={mapA} testId="map-a" />
        <MapPage mapKey={mapB} testId="map-b" />
      </Wrapper>
    )

    await screen.findAllByText('map-row')
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
    expect(screen.getByTestId('map-a')).toHaveTextContent('map-row')
    expect(screen.getByTestId('map-b')).toHaveTextContent('map-row')

    const mapC = new Map<string, unknown>([
      ['page', 1],
      ['date', '2026-12-09']
    ])

    rerender(
      <Wrapper>
        <div data-testid="page-hidden">hidden</div>
      </Wrapper>
    )
    rerender(
      <Wrapper>
        <MapPage mapKey={mapC} testId="map-c" />
      </Wrapper>
    )

    await sleep(60)
    expect(screen.getByTestId('map-c')).toHaveTextContent('map-row')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
