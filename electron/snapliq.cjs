// Same-user, local quick capture only. Never accept a file path, a renderer
// command, or a prompt id from a caller. No TCP port or clipboard is involved.
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const { randomBytes, randomUUID, timingSafeEqual } = require('node:crypto')
const { TextDecoder } = require('node:util')

const limit = 1024 * 1024
const markerName = 'snapliq-quick-v1'
function address(id) {
  return process.platform === 'win32' ? '\\\\.\\pipe\\pvp-sl-' + id : '/tmp/pvp-sl-' + id + '.sock'
}

function createSnapliqReceiver({ directory, send }) {
  const id = randomBytes(16).toString('hex')
  const secret = randomBytes(16).toString('hex')
  const marker = path.join(directory, markerName)
  const descriptor = process.pid + ':' + id + secret
  const pending = new Map()
  const clients = new Set()
  let stopped = false
  const server = net.createServer(socket => {
    clients.add(socket)
    let requestId
    const deadline = setTimeout(() => socket.destroy(), 8000)
    socket.on('error', () => socket.destroy())
    socket.once('close', () => {
      clearTimeout(deadline)
      clients.delete(socket)
      pending.delete(requestId)
    })
    // One frame per connection: 32 ASCII bytes of per-launch capability,
    // a little-endian uint32, then exactly that many UTF-8 bytes.
    const header = Buffer.alloc(36)
    let offset = 0, body
    function finish(code) {
      socket.off('data', read)
      socket.end(code)
    }
    function read(data) {
      if (!body) {
        const copied = data.copy(header, offset)
        offset += copied
        if (offset < header.length) return
        const length = header.readUInt32LE(32)
        if (!timingSafeEqual(header.subarray(0, 32), Buffer.from(secret)) || length > limit) return finish('E')
        body = Buffer.alloc(length)
        data = data.subarray(copied)
        offset = 0
      }
      if (data.length > body.length - offset) return finish('E')
      offset += data.copy(body, offset)
      if (offset < body.length) return
      socket.off('data', read)
      if (!body.length) return finish('R') // Non-mutating compatibility probe
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(body)
        if (!text.trim() || text.includes('\0')) return finish('E')
        requestId = 'snapliq:' + randomUUID()
        pending.set(requestId, finish)
        send({ type: 'snapliq-add', requestId, text })
      } catch { finish('E') }
    }
    socket.on('data', read)
  })
  server.maxConnections = 8
  function stop() {
    if (stopped) return
    stopped = true
    for (const socket of clients) socket.destroy()
    pending.clear()
    // Don't remove a marker installed by a newer process on exit.
    try { if (fs.readFileSync(marker, 'utf8') === descriptor) fs.unlinkSync(marker) } catch {}
    if (server.listening) server.close()
  }
  server.on('error', stop)
  server.listen(address(id), () => {
    if (stopped) return server.close()
    const tmp = marker + '.' + id
    try {
      if (process.platform !== 'win32') fs.chmodSync(address(id), 0o600)
      // Only the random rendezvous information lives on disk, never the text.
      fs.writeFileSync(tmp, descriptor, { mode: 0o600, flag: 'wx' })
      fs.renameSync(tmp, marker)
    } catch {
      try { fs.unlinkSync(tmp) } catch {}
      stop()
    }
  })
  return {
    stop,
    acceptResult(result) {
      if (typeof result?.requestId !== 'string' || !result.requestId.startsWith('snapliq:')) return false
      const finish = pending.get(result.requestId)
      pending.delete(result.requestId)
      if (finish) finish(result.ok && result.data === 'saved' ? 'S' : result.ok && result.data === 'duplicate' ? 'D' : 'E')
      return true
    },
  }
}
module.exports = { createSnapliqReceiver, address, markerName, limit }
