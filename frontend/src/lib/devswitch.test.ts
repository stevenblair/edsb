import { describe, expect, it } from 'vitest'
import { devSwitchesAllowed, pageHash, pageSwitches } from './devswitch'

const at = (protocol: string, hostname: string) => ({ protocol, hostname })

describe('development switches', () => {
  it('are allowed on the dev server and on pages served from this machine', () => {
    expect(devSwitchesAllowed(at('https:', 'example.pages.dev'), true)).toBe(true)
    expect(devSwitchesAllowed(at('http:', 'localhost'), false)).toBe(true)
    expect(devSwitchesAllowed(at('http:', '127.0.0.1'), false)).toBe(true)
    expect(devSwitchesAllowed(at('http:', 'app.localhost'), false)).toBe(true)
  })
  it('are ignored on the hosted site and in the packaged desktop app', () => {
    expect(devSwitchesAllowed(at('https:', 'example.pages.dev'), false)).toBe(false)
    expect(devSwitchesAllowed(at('https:', 'localhost.example.com'), false)).toBe(false)
    expect(devSwitchesAllowed(at('http:', 'wails.localhost'), false)).toBe(false)
    expect(devSwitchesAllowed(at('wails:', 'wails'), false)).toBe(false)
    expect(devSwitchesAllowed(null, false)).toBe(false)
  })
  it('online, only the public switches get through', () => {
    const p = pageSwitches('?edit=1&ctx=ship&sample=1&liveforce=gamepad&siminput=1', false)
    expect([...p.keys()].sort()).toEqual(['liveforce', 'sample'])
    expect(pageSwitches('?edit=1&sample', true).get('edit')).toBe('1')
    expect(pageHash('#siminput', false)).toBe('')
    expect(pageHash('#sample', false)).toBe('#sample')
    expect(pageHash('#siminput', true)).toBe('#siminput')
  })
})
