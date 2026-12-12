const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createOptimizerAI, loadCatalog, validatePlan } = require('./optimizer-ai')
const safeStorage = { isEncryptionAvailable: () => true, encryptString: value => Buffer.from(value.split('').reverse().join('')), decryptString: value => value.toString().split('').reverse().join('') }
test('AI can only select named reversible local actions; generated commands never execute', () => {
  const catalog = loadCatalog(__dirname)
  assert.ok(catalog.length)
  assert.equal(catalog.some(item => /defender|isolation|winupdate|bloat/.test(item.id)), false)
  assert.throws(() => validatePlan({ summary: 'x', actions: [{ id: 'arbitrary-script', reason: 'x', script: 'evil' }] }, catalog))
  const input = { summary: 'x', actions: [{ id: catalog[0].id, reason: 'medição', script: 'evil' }] }
  assert.equal(validatePlan(input, catalog).actions[0].script, undefined)
  assert.throws(() => validatePlan({ ...input, actions: [input.actions[0], input.actions[0]] }, catalog))
})
test('analysis reads measured hardware and cannot apply before a reviewed plan', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'combo-ai-'))
  try {
    let executed = 0, prompt
    const action = loadCatalog(__dirname)[0]
    const ai = createOptimizerAI({ root: __dirname, userData: root, safeStorage,
      collectHardware: async () => ({ cpu: { Name: 'Measured CPU' }, os: { FreePhysicalMemory: 2048 } }),
      execute: async () => { executed++; return { ok: true, code: 0 } },
      request: async (_, body) => { prompt = JSON.parse(body.input[0].content); assert.equal(body.store, false); return { summary: 'Plano medido', warnings: [], actions: [{ id: action.id, reason: 'objetivo informado' }] } } })
    ai.saveKey('test-key-12345')
    assert.ok(!fs.readFileSync(path.join(root, 'ai-credential.json'), 'utf8').includes('test-key-12345'))
    await assert.rejects(() => ai.apply([action.id]), /Gere um plano/)
    const plan = await ai.analyze('Jogos')
    assert.equal(prompt.hardware.cpu.Name, 'Measured CPU'); assert.equal(plan.actions[0].id, action.id); assert.equal(executed, 0)
    await assert.rejects(() => ai.apply(['unknown']), /ausente/)
    assert.equal((await ai.apply([action.id])).ok, true); assert.equal(executed, 1)
    assert.equal((await ai.apply([action.id], 'revert')).ok, true); assert.equal(executed, 2)
    assert.equal(fs.readFileSync(path.join(root, 'ai-journal.jsonl'), 'utf8').trim().split('\n').length, 2)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})
test('hardware mismatch is rejected and Stop cancels analysis', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'combo-ai-'))
  try {
    const options = { root: __dirname, userData: root, safeStorage, collectHardware: async () => ({ cpu: { Name: 'Intel CPU' } }), execute: async () => { throw new Error('must not execute') } }
    const invalid = createOptimizerAI({ ...options, request: async () => ({ summary: 'x', actions: [{ id: 'amd-ryzen-cpu', reason: 'x' }] }) })
    invalid.saveKey('test-key-12345'); await assert.rejects(() => invalid.analyze('jogos'), /incompatível/)
    let ready
    const entered = new Promise(resolve => { ready = resolve })
    const ai = createOptimizerAI({ ...options, request: (_, __, signal) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }); ready() }) })
    const analysis = ai.analyze('jogos'); await entered; ai.cancel(); await assert.rejects(() => analysis, /cancelled/); assert.equal(ai.status().busy, false)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('Free is the default on every start, independently of saved personal and owner credentials', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'combo-free-'))
  try {
    fs.copyFileSync(path.join(__dirname, 'tweaks.js'), path.join(root, 'tweaks.js'))
    fs.writeFileSync(path.join(root, 'credentials.bundle.json'), JSON.stringify({ xingchi: 'test-community' }))
    const used = []
    const setup = () => createOptimizerAI({ root, userData: root, safeStorage, ownerAvailable: () => true,
      resolveOwnerKey: async () => { throw new Error('IP bloqueado') },
      collectHardware: async () => ({}),
      request: async key => { used.push(key); return { summary: 'ok', actions: [] } } })
    const ai = setup()
    assert.equal(ai.status().source, 'free')
    await ai.analyze('Jogos')
    ai.saveKey('test-personal')
    await ai.analyze('Jogos', 'personal')
    await assert.rejects(ai.analyze('Jogos', 'owner'), /IP bloqueado/)
    const restarted = setup()
    assert.equal(restarted.status().source, 'free')
    await restarted.analyze('Jogos')
    assert.deepEqual(used, ['test-community', 'test-personal', 'test-community'])
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('local Free profile, selected actions, journal and partial failure on revert', async t => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'opt-plan-'))
  t.after(() => fs.rmSync(userData, {recursive:true,force:true}))
  fs.writeFileSync(path.join(userData,'ai-free.json'), JSON.stringify({encrypted:safeStorage.encryptString('test-only').toString('base64')}))
  const items = loadCatalog(__dirname).filter(row => row.id !== 'amd-ryzen-cpu').slice(0,3)
  const calls = []
  const ai = createOptimizerAI({root:__dirname, userData, safeStorage,
    collectHardware:async()=>({cpu:{Name:'CPU'}}),
    request:async key=>{
      assert.equal(key,'test-only')
      return {summary:'Revisão', actions:items.map(({id})=>({id,reason:'teste'}))}
    },
    execute:async (id,cmd)=>{
      calls.push(cmd)
      return cmd === items[1].revert ? {ok:false,code:2,err:'simulado'} : {ok:true,code:0}
    }})
  assert.equal(ai.status().source,'free')
  await ai.analyze('teste')
  await assert.rejects(ai.apply([]),/Seleção/)
  await ai.apply([items[2].id])
  assert.deepEqual(calls,[items[2].apply])
  const result=await ai.apply(items.map(row=>row.id),'revert')
  assert.equal(result.ok,false)
  assert.equal(result.results[1].error,'simulado')
  assert.deepEqual(calls.slice(1),[items[0].revert,items[1].revert])
  assert.equal(fs.readFileSync(path.join(userData,'ai-journal.jsonl'),'utf8').trim().split('\n').length,3)
})
