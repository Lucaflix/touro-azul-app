// Servidor local sem dependências: node server.js  ->  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const aiTraining = require('./ai-training');

aiTraining.train(); // treinamento contextual em segundo plano, ao iniciar

const root = __dirname;
const port = Number(process.env.PORT) || 3000;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8'
};

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 500000) { reject(new Error('Pedido muito grande')); req.destroy(); }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function aiConfig() {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'ai-config.json'), 'utf8')); }
  catch (e) { return {}; }
}

async function handleAI(req, res) {
  const config = aiConfig();
  if (!config.apiKey) {
    sendJson(res, 200, { fallback: true, error: 'IA não configurada. Crie ai-config.json com sua chave da OpenAI.' });
    return;
  }

  let command = '';
  try {
    const body = JSON.parse(await readBody(req));
    command = String(body.command || '').slice(0, 500);
  } catch (e) {
    sendJson(res, 400, { error: 'Pedido inválido' });
    return;
  }
  if (!command) { sendJson(res, 400, { error: 'Comando vazio' }); return; }

  const system = aiTraining.systemPrompt();

  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + config.apiKey },
      body: JSON.stringify({
        model: config.model || 'gpt-4o-mini',
        temperature: 0,
        messages: [{ role: 'system', content: system }, { role: 'user', content: command }]
      })
    });
    if (!r.ok) { sendJson(res, 502, { error: 'Falha na API de IA (' + r.status + ')' }); return; }
    const data = await r.json();
    let text = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const result = JSON.parse(text);
    aiTraining.learn(command, result); // aprende em segundo plano para uso futuro
    sendJson(res, 200, result);
  } catch (e) {
    sendJson(res, 502, { error: 'Erro ao consultar a IA: ' + e.message });
  }
}

// Fila de geração: o provedor gratuito permite 1 imagem a cada 45s.
// O servidor espera em segundo plano e o app acompanha o progresso sem erro de tempo limite.
const jobs = new Map();
let lastGenAt = 0;
let generationQueue = Promise.resolve();

async function generateImageBuffer(prompt, w, h) {
  let buf = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const since = Date.now() - lastGenAt;
      if (lastGenAt && since < 46000) await new Promise(r => setTimeout(r, 46000 - since));
      lastGenAt = Date.now();
      const upstream = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) +
        '?width=' + w + '&height=' + h + '&seed=' + Math.floor(Math.random() * 999999) + '&nologo=true';
      const r = await fetch(upstream, { signal: AbortSignal.timeout(60000) });
      if (r.ok) {
        const candidate = Buffer.from(await r.arrayBuffer());
        if (candidate.length > 1000) { buf = candidate; break; }
      } else {
        let wait = 3;
        try {
          const j = JSON.parse(await r.text());
          const m = ((j.error && j.error.message) || '').match(/Retry after (\d+)s/i);
          if (m) wait = Math.min(50, parseInt(m[1], 10) + 2);
        } catch (e) { /* resposta não JSON */ }
        await new Promise(resolve => setTimeout(resolve, wait * 1000));
      }
    } catch (e) {
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
  return buf;
}

async function processJob(id, prompt, w, h) {
  const job = jobs.get(id);
  if (!job) return;
  try {
    job.status = 'working';
    const task = generationQueue.then(() => generateImageBuffer(prompt, w, h));
    generationQueue = task.then(() => undefined, () => undefined);
    const buf = await task;
    if (buf) { job.data = buf; job.status = 'done'; }
    else { job.status = 'error'; job.error = 'Não foi possível gerar a imagem.'; }
  } catch (e) {
    job.status = 'error'; job.error = e.message;
  }
}

async function handleImageStart(req, res) {
  try {
    const b = JSON.parse(await readBody(req));
    const prompt = String(b.prompt || '').slice(0, 600);
    if (!prompt) { sendJson(res, 400, { error: 'Prompt vazio' }); return; }
    const w = Math.min(1024, Math.max(320, Number(b.w) || 1024));
    const h = Math.min(576, Math.max(320, Number(b.h) || 576));
    const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    jobs.set(id, { status: 'queued', data: null, error: null, created: Date.now() });
    processJob(id, prompt, w, h);
    sendJson(res, 200, { id, eta: 45 });
    if (jobs.size > 30) {
      const cutoff = Date.now() - 10 * 60 * 1000;
      for (const [k, v] of jobs) if (v.created < cutoff) jobs.delete(k);
    }
  } catch (e) {
    sendJson(res, 400, { error: 'Pedido inválido' });
  }
}

function handleImageStatus(req, res) {
  const id = new URL(req.url, 'http://localhost').searchParams.get('id');
  const job = jobs.get(id);
  if (!job) { sendJson(res, 404, { error: 'Não encontrado' }); return; }
  sendJson(res, 200, { status: job.status, error: job.error, waited: Math.round((Date.now() - job.created) / 1000) });
}

function handleImageResult(req, res) {
  const id = new URL(req.url, 'http://localhost').searchParams.get('id');
  const job = jobs.get(id);
  if (!job || job.status !== 'done' || !job.data) { sendJson(res, 404, { error: 'Não pronto' }); return; }
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Content-Length': job.data.length });
  res.end(job.data);
}

function handler(req, res) {
  const apiPath = req.url ? req.url.split('?')[0] : '';
  if (apiPath === '/api/image/start') {
    if (req.method !== 'POST') { sendJson(res, 405, { error: 'Use POST' }); return; }
    handleImageStart(req, res);
    return;
  }
  if (apiPath === '/api/image/status') { handleImageStatus(req, res); return; }
  if (apiPath === '/api/image/result') { handleImageResult(req, res); return; }
  if (req.url && req.url.split('?')[0] === '/api/ai') {
    if (req.method !== 'POST') { sendJson(res, 405, { error: 'Use POST' }); return; }
    handleAI(req, res);
    return;
  }

  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const relativePath = path.normalize(urlPath).replace(/^[/\\]+/, '');
  const file = path.resolve(root, relativePath);
  const relative = path.relative(root, file);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    res.writeHead(403).end('Acesso negado');
    return;
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado');
      return;
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
}

if (require.main === module) {
  http.createServer(handler).listen(port, () => {
    console.log('Touro Azul (HTTP) em http://localhost:' + port);
  });
}

module.exports = handler;
