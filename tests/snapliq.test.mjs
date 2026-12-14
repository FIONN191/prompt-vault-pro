import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { createSnapliqReceiver, address, markerName, limit } from '../electron/snapliq.cjs'
import { quickCaptureForm, hasQuickCapture } from '../src/utils/quickCapture.js'
import { loadPrompts } from '../src/utils/storage.js'

test('both entry points use the panel format without altering the text', () => {
  const regular = quickCaptureForm('  A prompt\nwith two lines  ', 'Pictures', ' my title ')
  assert.equal(regular.title, 'my title')
  assert.equal(regular.englishPrompt, 'A prompt\nwith two lines')
  assert.deepEqual(regular.tags, ['快速录入'])
  const mixed = quickCaptureForm(' 第一行\n  Use \${language} & 🎬 ', null, '', true)
  assert.equal(mixed.chinesePrompt, '第一行\n  Use \${language} & 🎬')
  assert.equal(mixed.englishPrompt, '')
  assert.deepEqual(mixed.tags, ['快速录入', 'Snapliq'])
  assert.equal(mixed.title, '第一行 Use \${language} & 🎬')
  assert.equal(quickCaptureForm('x'.repeat(23) + '🎬hi').title, 'x'.repeat(23) + '🎬')
  assert.ok(hasQuickCapture([mixed], quickCaptureForm(mixed.chinesePrompt.replace('\n','\r\n'))))
  assert.ok(!hasQuickCapture([mixed], quickCaptureForm(mixed.chinesePrompt + '!')))
  assert.throws(() => quickCaptureForm(' \t\n'))
})
test('background add does not seed or reset storage on failures', () => {
  let writes = 0
  for (const input of [null, 'not json', '{}']) {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, value: { getItem: () => input, setItem: () => { writes++ } },
    })
    try { assert.throws(() => loadPrompts({ requireExisting: true })) }
    finally { delete globalThis.localStorage }
  }
  assert.equal(writes, 0)
})

test('per-user transport is bounded, supports fragmented UTF-8, and waits for a write acknowledgement', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pvp-bridge-'))
  const marker = path.join(directory, markerName)
  const requests = []
  const receiver = createSnapliqReceiver({
    directory,
    send: command => {
      requests.push(command)
      if (command.text === 'no writer') throw Error('unavailable')
      setTimeout(() => receiver.acceptResult({
        requestId: command.requestId,
        ok: command.text !== 'failed',
        data: command.text === 'duplicate' ? 'duplicate' : 'saved',
      }), 10)
    },
  })
  t.after(() => { receiver.stop(); fs.rmSync(directory, { recursive:true, force:true }) })
  for (let i=0; i<100 && !fs.existsSync(marker); i++) await wait(10)
  assert.ok(fs.existsSync(marker))
  if (process.platform !== 'win32') assert.equal(fs.statSync(marker).mode & 0o777, 0o600)
  const [pid,key] = fs.readFileSync(marker,'utf8').split(':')
  assert.equal(Number(pid), process.pid)
  const endpoint = address(key.slice(0,32))
  const send = async (text, options = {}) => {
    const client = net.connect(endpoint)
    await once(client, 'connect')
    const payload = Buffer.from(text)
    const header = Buffer.alloc(36)
    header.write(options.badToken ? '0'.repeat(32) : key.slice(32))
    header.writeUInt32LE(options.length ?? payload.length,32)
    const reply = once(client,'data')
    if (options.split) {
      client.write(header.subarray(0, 6))
      await wait(5)
      client.write(Buffer.concat([header.subarray(6),payload.subarray(0,1)]))
      await wait(5)
      client.write(payload.subarray(1))
    } else client.write(Buffer.concat([header,payload]))
    const [result] = await reply
    client.destroy()
    return result.toString()
  }
  assert.equal(await send(''), 'R')
  for (const input of ['   ', '\n', 'bad\0text', [0xff]]) assert.equal(await send(input),'E')
  assert.equal(await send('denied', {badToken:true}),'E')
  assert.equal(await send('',{length:limit+1}),'E')
  assert.equal(requests.length, 0)
  const text = '中文\n  "quotes", \\slash, 🚲 </script>'
  assert.equal(await send(text, {split:true}), 'S')
  assert.equal(requests[0].text, text)
  assert.equal(requests[0].type, 'snapliq-add')
  assert.deepEqual(await Promise.all(['new', 'duplicate', 'failed', 'no writer'].map(v=>send(v))), ['S','D','E','E'])
  assert.equal(await send('x'.repeat(limit)), 'S')
  assert.equal(new Set(requests.map(r => r.requestId)).size, requests.length)
  assert.equal(receiver.acceptResult({requestId:'manual-add',ok:true}), false)
  assert.deepEqual(fs.readdirSync(directory), [markerName])
  receiver.stop()
  assert.ok(!fs.existsSync(marker))
})
