import { act, screen } from '@testing-library/react'
import useSWR, { useSWRConfig } from 'swr'
import { createKey, createResponse, renderWithConfig, sleep } from './utils'

describe('useSWR - mutation dedupe', () => {
  it('should share one in-flight mutation for the same key', async () => {
    const key = createKey()
    const written: string[] = []
    let mutate

    function Page() {
      mutate = useSWRConfig().mutate
      const { data } = useSWR(key, () => 'initial')
      written.push(data)
      return <div>data:{data}</div>
    }

    renderWithConfig(<Page />)
    await screen.findByText('data:initial')

    let first
    let second
    await act(async () => {
      first = mutate(
        key,
        Promise.resolve('first').then(value => {
          return new Promise<string>(resolve =>
            setTimeout(() => resolve(value), 50)
          )
        }),
        { revalidate: false }
      )
      second = mutate(
        key,
        Promise.resolve('second').then(value => {
          return new Promise<string>(resolve =>
            setTimeout(() => resolve(value), 10)
          )
        }),
        { revalidate: false }
      )
      await Promise.all([first, second])
    })

    expect(await first).toBe('first')
    expect(await second).toBe('first')
    expect(written).toContain('first')
    expect(written).not.toContain('second')
    screen.getByText('data:first')
  })

  it('should roll back to the data before the shared mutation started', async () => {
    const key = createKey()
    const written: string[] = []
    let mutate

    function Page() {
      mutate = useSWRConfig().mutate
      const { data } = useSWR(key, () => 'initial')
      written.push(data)
      return <div>data:{data}</div>
    }

    renderWithConfig(<Page />)
    await screen.findByText('data:initial')

    const first = mutate(
      key,
      createResponse(new Error('failed'), { delay: 50 }),
      {
        optimisticData: 'first-optimistic',
        revalidate: false,
        throwOnError: false
      }
    )
    const second = mutate(key, createResponse('second', { delay: 10 }), {
      optimisticData: 'second-optimistic',
      revalidate: false
    })
    await act(() => sleep(20))
    expect(written).toContain('first-optimistic')
    expect(written).not.toContain('second-optimistic')

    await act(async () => {
      await Promise.allSettled([first, second])
    })
    await act(() => sleep(20))

    await screen.findByText('data:initial')
  })

  it('should not restore a shared mutation result after unload', async () => {
    const key = createKey()
    let mutate
    let unload
    const provider = new Map<string, any>()

    function Page() {
      const config = useSWRConfig()
      mutate = config.mutate
      unload = config.unload
      const { data } = useSWR(key, () => 'initial', {
        revalidateIfStale: false
      })
      return <div>data:{data}</div>
    }

    renderWithConfig(<Page />, { provider: () => provider })
    await screen.findByText('data:initial')

    const first = mutate(key, createResponse('mutated', { delay: 50 }), {
      revalidate: false
    })
    const second = mutate(key, createResponse('other', { delay: 20 }), {
      revalidate: false
    })
    unload({ revalidate: false })

    await Promise.allSettled([first, second])
    await act(() => sleep(20))

    expect(provider.get(key)).toBeUndefined()
  })
})
