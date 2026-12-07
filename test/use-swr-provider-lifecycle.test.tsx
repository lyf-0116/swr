import { fireEvent, screen } from '@testing-library/react'
import { act, useState } from 'react'
import useSWR, { SWRConfig, useSWRConfig } from 'swr'
import { initCache } from 'swr/_internal'
import { createKey, renderWithGlobalCache, sleep } from './utils'

describe('useSWR - shared provider lifecycle', () => {
  it('should keep receiving writes after the first SWRConfig unmounts', async () => {
    const key = createKey()
    const cache = new Map<any, any>([[key, { data: 'initial' }]])
    let write: (value: string) => void

    function Widget() {
      const { data } = useSWR(key, null)
      return <div>widget:{data}</div>
    }

    function Modal() {
      const { mutate } = useSWRConfig()
      write = value => mutate(key, value, false)
      return <div>modal</div>
    }

    function Page() {
      const [open, setOpen] = useState(true)
      const [, rerender] = useState(0)
      return (
        <>
          <button onClick={() => setOpen(!open)}>toggle-modal</button>
          <button onClick={() => rerender(v => v + 1)}>rerender</button>
          {open && (
            <SWRConfig value={{ provider: () => cache }}>
              <Modal />
            </SWRConfig>
          )}
          <SWRConfig value={{ provider: () => cache }}>
            <Widget />
            <Widget />
          </SWRConfig>
        </>
      )
    }

    renderWithGlobalCache(<Page />)
    screen.getAllByText('widget:initial')

    fireEvent.click(screen.getByText('toggle-modal'))
    expect(screen.queryByText('modal')).toBeNull()

    // The widget is still using the provider while the modal is closed.
    fireEvent.click(screen.getByText('rerender'))
    screen.getAllByText('widget:initial')

    fireEvent.click(screen.getByText('toggle-modal'))
    screen.getByText('modal')
    await act(async () => write!('updated'))

    expect(cache.get(key).data).toBe('updated')
    screen.getAllByText('widget:updated')
  })

  it('should keep receiving writes when the modal mounts after the widget', async () => {
    const key = createKey()
    const cache = new Map<any, any>([[key, { data: 'initial' }]])
    let write: (value: string) => void

    function Widget() {
      const { data } = useSWR(key, null)
      return <div>widget:{data}</div>
    }

    function Modal() {
      const { mutate } = useSWRConfig()
      write = value => mutate(key, value, false)
      return <div>modal</div>
    }

    function Page() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <button onClick={() => setOpen(!open)}>toggle-modal</button>
          <SWRConfig value={{ provider: () => cache }}>
            <Widget />
            <Widget />
          </SWRConfig>
          {open && (
            <SWRConfig value={{ provider: () => cache }}>
              <Modal />
            </SWRConfig>
          )}
        </>
      )
    }

    renderWithGlobalCache(<Page />)
    screen.getAllByText('widget:initial')

    fireEvent.click(screen.getByText('toggle-modal'))
    expect(screen.queryByText('modal')).toBeNull()
    screen.getAllByText('widget:initial')

    fireEvent.click(screen.getByText('toggle-modal'))
    screen.getByText('modal')
    await act(async () => write!('updated'))

    expect(cache.get(key).data).toBe('updated')
    screen.getAllByText('widget:updated')
  })

  it('should register provider listeners once and release them after the last SWRConfig unmounts', () => {
    const cache = new Map()
    const initFocus = jest.fn()
    const initReconnect = jest.fn()
    const unsubscribeFocus = jest.fn()
    const unsubscribeReconnect = jest.fn()

    function Widget() {
      const { data } = useSWR('key', null)
      return <div>widget:{data}</div>
    }

    function Page() {
      const [showModal, setShowModal] = useState(true)
      const [showWidget, setShowWidget] = useState(true)
      return (
        <>
          <button onClick={() => setShowModal(v => !v)}>toggle-modal</button>
          <button onClick={() => setShowWidget(v => !v)}>toggle-widget</button>
          {showModal && (
            <SWRConfig
              value={{
                provider: () => cache,
                initFocus: () => {
                  initFocus()
                  return unsubscribeFocus
                },
                initReconnect: () => {
                  initReconnect()
                  return unsubscribeReconnect
                }
              }}
            >
              <Widget />
            </SWRConfig>
          )}
          {showWidget && (
            <SWRConfig value={{ provider: () => cache }}>
              <Widget />
            </SWRConfig>
          )}
        </>
      )
    }

    const { unmount } = renderWithGlobalCache(<Page />)
    expect(initFocus).toHaveBeenCalledTimes(1)
    expect(initReconnect).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('toggle-modal'))
    expect(unsubscribeFocus).not.toHaveBeenCalled()
    expect(unsubscribeReconnect).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('toggle-modal'))
    expect(initFocus).toHaveBeenCalledTimes(1)
    expect(initReconnect).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('toggle-widget'))
    expect(unsubscribeFocus).not.toHaveBeenCalled()
    expect(unsubscribeReconnect).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('toggle-modal'))
    expect(unsubscribeFocus).toHaveBeenCalledTimes(1)
    expect(unsubscribeReconnect).toHaveBeenCalledTimes(1)

    unmount()
    expect(unsubscribeFocus).toHaveBeenCalledTimes(1)
    expect(unsubscribeReconnect).toHaveBeenCalledTimes(1)
  })

  it('should deduplicate a request for a key shared by multiple SWRConfig boundaries', async () => {
    const key = createKey()
    const cache = new Map([[key, { data: 'initial' }]])
    const fetcher = jest.fn(async () => {
      await sleep(10)
      return 'fetched'
    })

    function Widget() {
      const { data } = useSWR(key, fetcher)
      return <div>widget:{data}</div>
    }

    function Page() {
      return (
        <>
          <SWRConfig value={{ provider: () => cache }}>
            <Widget />
          </SWRConfig>
          <SWRConfig value={{ provider: () => cache }}>
            <Widget />
          </SWRConfig>
        </>
      )
    }

    renderWithGlobalCache(<Page />)
    screen.getAllByText('widget:initial')
    await screen.findAllByText('widget:fetched')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('should not start a duplicate request when the first SWRConfig remounts mid-flight', async () => {
    const key = createKey()
    const cache = new Map()
    const fetcher = jest.fn(async () => {
      await sleep(50)
      return 'fetched'
    })

    function Widget() {
      const { data } = useSWR(key, fetcher)
      return <div>widget:{data}</div>
    }

    function Modal() {
      const { data } = useSWR(key, fetcher)
      return <div>modal:{data}</div>
    }

    function Page() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <button onClick={() => setOpen(!open)}>toggle-modal</button>
          {open && (
            <SWRConfig value={{ provider: () => cache }}>
              <Modal />
            </SWRConfig>
          )}
          <SWRConfig value={{ provider: () => cache }}>
            <Widget />
          </SWRConfig>
        </>
      )
    }

    renderWithGlobalCache(<Page />)
    await act(() => sleep(5))

    fireEvent.click(screen.getByText('toggle-modal'))
    fireEvent.click(screen.getByText('toggle-modal'))
    screen.getByText('modal:')

    await screen.findByText('widget:fetched')
    screen.getByText('modal:fetched')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('should release the latest listener set when initCache is re-entered', () => {
    const provider = new Map()
    let initCount = 0
    const released: number[] = []

    const initFocus = () => {
      initCount++
      const currentInit = initCount
      return () => {
        released.push(currentInit)
      }
    }
    const initReconnect = () => () => undefined

    const [, , initProvider, unmount] = initCache(provider, {
      initFocus,
      initReconnect
    })

    initProvider()
    unmount()
    initProvider()
    unmount()

    expect(initCount).toBe(2)
    expect(released).toEqual([1, 2])
  })
})
