// Run via node_modules/.bin/electron tests/snapliq-desktop-smoke.cjs after npm run build.
// This harness drives only an isolated fixture. It never sends a prompt to an
// installed profile, opens an editor, modifies login items, or uses the clipboard.
const { app, ipcMain } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const net = require('node:net')
const { once } = require('node:events')
const { setTimeout: wait } = require('node:timers/promises')
const { address, markerName } = require('../electron/snapliq.cjs')

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pvp-snapliq-test-'))
app.setPath('userData', profile)
app.setPath('sessionData', profile)
process.argv.push('--startup', '--user-data-dir=' + profile)
delete process.env.VITE_DEV_SERVER_URL
let snapshot, panel
ipcMain.on('desktop:snapshot', (_, list) => { snapshot = list })
ipcMain.on('desktop:ready', event => { panel = event.sender })
require('../electron/main.cjs')

async function until(predicate) {
  for (let i = 0; i < 240; i++) {
    if (await predicate()) return
    await wait(50)
  }
  throw new Error('Timeout in isolated quick capture test')
}
async function run() {
  await app.whenReady()
  assert.equal(app.getPath('userData'), profile)
  const marker = path.join(profile, markerName)
  await until(() => snapshot && panel && fs.existsSync(marker))
  assert.ok(panel.getURL().endsWith('#desktop-panel'))
  const [pid, key] = fs.readFileSync(marker,'utf8').split(':')
  assert.equal(+pid, process.pid)
  const start = snapshot.map(item => item.id)
  async function save(text) {
    const socket = net.connect(address(key.slice(0,32)))
    await once(socket, 'connect')
    const data = Buffer.from(text)
    const head = Buffer.alloc(36)
    head.write(key.slice(32))
    head.writeUInt32LE(data.length,32)
    const confirmed = once(socket,'data')
    socket.write(Buffer.concat([head,data]))
    const [result] = await confirmed
    socket.destroy()
    return result.toString()
  }
  const mixed = '雨后森林\n  Wide shot · f/4'
  const english = 'Morning mist in a valley\n  "35 mm" 🎬'
  assert.equal(await save(mixed),'S')
  assert.equal(await save(mixed.replace('\n','\r\n')),'D')
  assert.equal(await save(english),'S')
  await until(() => snapshot.length === start.length + 2)
  const [a,b] = snapshot
  assert.equal(a.englishPrompt, english)
  assert.equal(b.chinesePrompt, mixed)
  assert.deepEqual(snapshot.slice(2).map(item => item.id), start)
  for (const prompt of [a,b]) {
    assert.deepEqual(prompt.tags, ['快速录入','Snapliq'])
    assert.ok(prompt.category && prompt.title)
    assert.equal(prompt.isFavorite,false)
  }
  // Check the real hidden React panel in this test process. No GUI interaction.
  await until(async () => panel.executeJavaScript(
    "Array.from(document.querySelectorAll('.qv-card')).filter(el => el.textContent.includes('Snapliq') && el.textContent.includes('快速录入')).length === 2"
  ))
  console.log('PASS isolated renderer, both languages, one duplicate, preserved library, live Quick Prompt cards and tags')
}
run().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => {
  app.once('quit', () => { fs.rmSync(profile, {recursive: true, force: true}) })
  app.quit()
})
