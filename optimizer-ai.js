const fs = require('node:fs')
const path = require('node:path')
const https = require('node:https')
const vm = require('node:vm')

const MODEL = 'gpt-6.1-sol'
const ALLOWED = new Set(['ultimate-power', 'amd-ryzen-cpu', 'disable-mpo', 'hags-gamemode', 'disable-gamebar', 'emu-cpu-priority', 'dns-cloudflare'])
function loadCatalog(root) {
  const context = { window: {} }
  vm.runInNewContext(fs.readFileSync(path.join(root, 'tweaks.js'), 'utf8'), context, { timeout: 1000 })
  return Object.entries(context.window.OPTIMIZER_TWEAKS).flatMap(([category, items]) => items
    .filter(item => ALLOWED.has(item.id) && item.apply && item.revert)
    .map(item => ({ ...item, category })))
}
function validatePlan(value, catalog) {
  if (!value || typeof value.summary !== 'string' || !Array.isArray(value.actions) || value.actions.length > 7) throw new Error('A IA não retornou um plano válido.')
  const used = new Set()
  const actions = value.actions.map(action => {
    const known = catalog.find(item => item.id === action.id)
    if (!known || used.has(action.id) || typeof action.reason !== 'string' || !action.reason.trim()) throw new Error('O plano contém uma ação desconhecida, repetida ou sem justificativa.')
    used.add(action.id)
    return { id: known.id, title: known.title, category: known.category, reason: action.reason.slice(0, 1800), reversible: !!known.revert }
  })
  return { summary: value.summary.slice(0, 6000), warnings: (Array.isArray(value.warnings) ? value.warnings : []).filter(x => typeof x === 'string').slice(0, 10).map(x => x.slice(0, 1200)), actions }
}
function requestPlan(key, body, signal) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body))
    const req = https.request('https://api.xingchiapi.com/v1/responses', {
      method: 'POST', signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Content-Length': data.length, 'User-Agent': 'opencode/2.4.4' },
    }, res => {
      let text = ''
      res.on('data', chunk => { text += chunk.toString('utf8'); if (text.length > 2 * 1024 * 1024) req.destroy(new Error('A resposta da IA excedeu o limite.')) })
      res.on('error', reject)
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          let reason = ''
          try { const error = JSON.parse(text).error; reason = typeof error?.message === 'string' ? error.message.slice(0, 260) : '' } catch {}
          return reject(new Error(`A API Xingchi respondeu HTTP ${res.statusCode}. ${reason || 'Verifique a chave, a cota e a disponibilidade do modelo.'}`))
        }
        try {
          let result
          if (String(res.headers['content-type'] || '').includes('text/event-stream')) {
            let output = ''
            for (const line of text.split(/\r?\n/)) {
              if (!line.startsWith('data:')) continue
              const raw = line.slice(5).trim()
              if (!raw || raw === '[DONE]') continue
              const event = JSON.parse(raw)
              if (event.error || event.type === 'response.failed') throw new Error(event.error?.message || event.response?.error?.message || 'O provedor interrompeu a resposta.')
              if (event.type === 'response.output_text.delta') output += event.delta || ''
              if (event.type === 'response.completed') result = event.response
            }
            result = { ...(result || {}), output_text: output || result?.output_text }
          } else result = JSON.parse(text)
          if (result.error) throw new Error(result.error.message || 'Falha informada pelo provedor.')
          if (result.status === 'incomplete') throw new Error('A análise foi interrompida pelo provedor. Tente novamente.')
          const output = result.output_text || (result.output || []).flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('')
          resolve(JSON.parse(output.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()))
        } catch (error) { reject(new Error(`Plano de IA inválido: ${error.message}`)) }
      })
    })
    req.on('error', reject); req.end(data)
  })
}
function createOptimizerAI({ root, userData, safeStorage, collectHardware, execute, request = requestPlan, ownerAvailable = () => false, resolveOwnerKey }) {
  const catalog = loadCatalog(root)
  const credentialPath = path.join(userData, 'ai-credential.json')
  const journalPath = path.join(userData, 'ai-journal.jsonl')
  let plan = null, controller = null, busy = false
  const bundlePath = path.join(root, 'credentials.bundle.json')
  const localFree = path.join(userData, 'ai-free.json')
  function readFreeKey() {
    if (fs.existsSync(localFree)) {
      try {
        const data = JSON.parse(fs.readFileSync(localFree, 'utf8'))
        return safeStorage.decryptString(Buffer.from(data.encrypted, 'base64')).trim()
      } catch { return '' }
    }
    if (!fs.existsSync(bundlePath)) return ''
    const bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8').replace(/^\uFEFF/, ''))
    return typeof bundle.xingchi === 'string' ? bundle.xingchi.trim() : ''
  }
  function status() {
    const sources = []
    if (readFreeKey()) sources.push('free')
    if (process.env.XINGCHI_API_KEY) sources.push('environment')
    if (fs.existsSync(credentialPath)) sources.push('personal')
    if (ownerAvailable()) sources.push('owner')
    return { configured: sources.length > 0, busy, model: MODEL, source: sources[0] || 'none', sources }
  }
  async function resolveKey(source) {
    if (source === 'free') return readFreeKey()
    if (source === 'environment') return process.env.XINGCHI_API_KEY
    if (source === 'owner' && ownerAvailable() && resolveOwnerKey) return resolveOwnerKey()
    if (source === 'personal' && fs.existsSync(credentialPath)) {
      try {
        const stored = JSON.parse(fs.readFileSync(credentialPath, 'utf8'))
        return safeStorage.decryptString(Buffer.from(stored.encrypted, 'base64'))
      } catch { throw new Error('A chave pessoal não pode ser lida neste perfil. Salve a chave novamente.') }
    }
    throw new Error('Conexão indisponível. Escolha outra conexão ou salve uma chave pessoal.')
  }
  function saveKey(value) {
    if (typeof value !== 'string' || value.trim().length < 8 || value.length > 512) throw new Error('Chave Xingchi inválida.')
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Criptografia indisponível neste Windows.')
    const encrypted = safeStorage.encryptString(value.trim())
    if (safeStorage.decryptString(encrypted) !== value.trim()) throw new Error('Falha ao validar a criptografia da chave.')
    fs.mkdirSync(userData, { recursive: true })
    fs.writeFileSync(credentialPath, JSON.stringify({ encrypted: encrypted.toString('base64') }), { mode: 0o600 })
    return status()
  }
  async function analyze(goal, source = status().source) {
    if (busy) throw new Error('Uma análise ou aplicação já está em andamento.')
    if (typeof goal !== 'string' || goal.length > 2000) throw new Error('Objetivo inválido.')
    busy = true; plan = null; controller = new AbortController()
    const timeout = setTimeout(() => controller?.abort(), 90000)
    try {
      const apiKey = await resolveKey(source)
      if (!apiKey) throw new Error('A conexão selecionada está sem chave.')
      const hardware = await collectHardware()
      controller.signal.throwIfAborted()
      const instructions = 'Você analisa um PC Windows e propõe um plano de otimização fundamentado nos dados medidos. Responda apenas JSON: {"summary":"...","warnings":["..."],"actions":[{"id":"id do catálogo","reason":"justificativa específica"}]}. Use somente IDs do catálogo e nunca gere scripts. Pode recomendar zero ações. Não invente sensores, gargalos, ganhos de FPS, compatibilidade ou medidas não fornecidas. Não confunda pouca RAM livre com defeito. Considere notebook, bateria, consumo e temperatura desconhecida. Não recomende tweaks específicos de AMD em outra CPU. MPO e HAGS precisam de diagnóstico; não são melhorias universais. DNS não aumenta FPS e depende da rede. Reversão do catálogo restaura valores predefinidos, não garante o estado original. Explique o que medir antes/depois. Responda em português.'
      const response = await request(apiKey, { model: MODEL, instructions, input: [{ role: 'user', content: JSON.stringify({ goal, hardware, catalog: catalog.map(({ id, title, desc }) => ({ id, title, description: desc })) }) }], store: false, reasoning: { effort: 'medium' }, stream: true }, controller.signal)
      const validated = validatePlan(response, catalog)
      if (validated.actions.some(action => action.id === 'amd-ryzen-cpu') && !/AMD|Ryzen/i.test(hardware.cpu?.Name || '')) throw new Error('A IA sugeriu um ajuste AMD incompatível com a CPU detectada. Gere outro plano.')
      plan = { ...validated, createdAt: new Date().toISOString(), hardware, model: MODEL }
      return plan
    } finally { clearTimeout(timeout); busy = false; controller = null }
  }
  async function apply(ids, mode = 'apply') {
    if (busy) throw new Error('Uma operação já está em andamento.')
    if (!plan) throw new Error('Gere um plano antes de aplicar.')
    if (!Array.isArray(ids) || !ids.length || ids.length > 7 || new Set(ids).size !== ids.length || !['apply', 'revert'].includes(mode)) throw new Error('Seleção inválida.')
    const selected = ids.map(id => {
      if (!plan.actions.some(action => action.id === id)) throw new Error('Ação ausente no plano revisado.')
      const action = catalog.find(action => action.id === id)
      if (!action?.[mode]) throw new Error('Operação indisponível no catálogo.')
      return action
    })
    busy = true
    try {
      const results = []
      fs.mkdirSync(userData, { recursive: true })
      for (const action of selected) {
        const result = await execute(`ai-${action.id}`, action[mode])
        const record = { time: new Date().toISOString(), id: action.id, title: action.title, mode, ok: result.ok, code: result.code, error: result.ok ? '' : (result.err || result.out || '').slice(-1500) }
        fs.appendFileSync(journalPath, JSON.stringify(record) + '\n')
        results.push(record)
        if (!result.ok) break
      }
      return { ok: results.every(item => item.ok), results }
    } finally { busy = false }
  }
  return { status, saveKey, analyze, apply, cancel: () => controller?.abort(), catalog: catalog.map(({ id, title }) => ({ id, title })) }
}
module.exports = { createOptimizerAI, validatePlan, loadCatalog }
