const https = require("https");
const crypto = require("crypto");
const net = require("net");
const { execFile } = require("child_process");

function powershell(script, input = "") {
  return new Promise((resolve, reject) => {
    const child = execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 12000, maxBuffer: 65536 },
      (error, stdout) => error ? reject(new Error("Identidade ou credencial privada indisponível neste Windows.")) : resolve(stdout.trim()));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

async function hardwareId() {
  if (process.platform !== "win32") throw new Error("O modelo privado exige o Windows cadastrado.");
  const identity = await powershell("$ErrorActionPreference='Stop'; $g=(Get-ItemProperty -LiteralPath 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography').MachineGuid; $u=(Get-CimInstance Win32_ComputerSystemProduct).UUID; if (!$g -or !$u) { throw 'HWID unavailable' }; Write-Output ($g.Trim().ToLowerInvariant()+'|'+$u.Trim().ToLowerInvariant())");
  return crypto.createHash("sha256").update(identity).digest("hex");
}

function requestJson(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers, timeout: 10000 }, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk.toString("utf8");
        if (body.length > 2 * 1024 * 1024) req.destroy(new Error("Resposta da API excedeu o limite."));
      });
      res.on("error", reject);
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(new Error(`API respondeu HTTP ${res.statusCode}.`));
        try { resolve(JSON.parse(body)); } catch { reject(new Error("A API não retornou JSON válido.")); }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Tempo esgotado ao consultar a API.")));
  });
}

function parseBalance(data) {
  if (!data || data.isValid !== true) throw new Error("A API não confirmou a validade da chave.");
  const remaining = data.remaining ?? data.quota?.remaining ?? data.balance;
  const unit = data.unit ?? data.quota?.unit;
  if (typeof remaining !== "number" || !Number.isFinite(remaining) || typeof unit !== "string" || !unit) {
    throw new Error("A API não informou saldo real e unidade.");
  }
  const finite = (n) => typeof n === "number" && Number.isFinite(n) ? n : null;
  const accountBalance = finite(data.balance);
  return { remaining: accountBalance ?? remaining, unit, kind: accountBalance !== null ? "account" : data.quota ? "key_quota" : "reported_remaining", accountBalance,
    limit: finite(data.quota?.limit), used: finite(data.quota?.used),
    totalCost: finite(data.usage?.total?.actual_cost), inputTokens: finite(data.usage?.total?.input_tokens),
    outputTokens: finite(data.usage?.total?.output_tokens), checkedAt: new Date().toISOString() };
}

function createModelService({ models, policy = {}, savePolicy = async () => {}, getApiKey = (model) => model.apiKey, getHardwareId = hardwareId, request = requestJson, unseal = (sealed) => powershell(
  "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); $b=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($s),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Text.Encoding]::UTF8.GetString($b)", sealed) }) {
  policy = { ...policy };
  async function authorizeOwner() {
    if (policy.version !== 1 || !/^[a-f0-9]{64}$/.test(policy.hwidSha256) || !net.isIP(policy.allowedPublicIp)) {
      throw new Error("Cadastro de acesso privado inválido.");
    }
    if (await getHardwareId() !== policy.hwidSha256) throw new Error("Modelo privado bloqueado: HWID diferente do PC cadastrado.");
    const key = await unseal(policy.sealedApiKey);
    if (!key) throw new Error("Credencial privada indisponível neste perfil Windows.");
  }
  async function authorizePrivate() {
    await authorizeOwner();
    const result = await request("https://api.ipify.org?format=json");
    if (result.ip !== policy.allowedPublicIp) throw new Error("Modelo privado bloqueado: IP público diferente do cadastrado.");
  }
  async function rebindPrivateIp() {
    await authorizeOwner();
    const result = await request("https://api.ipify.org?format=json");
    if (!net.isIP(result.ip)) throw new Error("Não foi possível confirmar o IP público atual.");
    const next = { ...policy, allowedPublicIp: result.ip };
    await savePolicy(next);
    policy = next;
    return { ok: true };
  }

  async function resolveModel(id) {
    const model = models.find((m) => m.id === id);
    if (!model) throw new Error("Modelo desconhecido.");
    if (!model.private) {
      const apiKey = await getApiKey(model);
      if (!apiKey) throw new Error("Configure a chave deste provedor em APIs, na barra superior.");
      return { ...model, apiKey };
    }
    await authorizePrivate();
    const apiKey = await unseal(policy.sealedApiKey);
    if (!apiKey) throw new Error("Credencial privada indisponível.");
    return { ...model, apiKey };
  }

  async function listModels() {
    let owner = false, privateError = null;
    try { await authorizeOwner(); owner = true; await authorizePrivate(); } catch (error) { privateError = error.message; }
    return models.filter((m) => !m.private || owner).map(({ apiKey, baseUrl, extraHeaders, ...publicModel }) => ({ ...publicModel,
      ...(publicModel.private ? { locked: !!privateError, accessError: privateError } : {}) }));
  }

  async function balance(id) {
    try {
      const model = await resolveModel(id);
      if (!model.reasoning) throw new Error("Este modelo não possui consulta de saldo configurada.");
      const data = await request(`${model.baseUrl.replace(/\/+$/, "")}/usage`, {
        Authorization: `Bearer ${model.apiKey}`, Accept: "application/json", ...(model.extraHeaders || {})
      });
      const result = parseBalance(data);
      if (model.private) await authorizePrivate();
      return { ok: true, ...result };
    } catch (error) { return { ok: false, error: error.message }; }
  }
  return { listModels, resolveModel, balance, authorizePrivate, rebindPrivateIp };
}

module.exports = { createModelService, parseBalance };
