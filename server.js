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

async function handleDose(req, res) {
  const config = aiConfig();

  let b = {};
  try { b = JSON.parse(await readBody(req)); }
  catch (e) { sendJson(res, 400, { error: 'Pedido inválido' }); return; }

  const system = 'Você é um piscineiro profissional experiente do dia a dia. ' +
    'Você recebe a análise da cor da água feita pela foto (RGB médio), o volume em litros e uma sugestão de doses. ' +
    'Ajuste cloro, barrilha e sulfato de alumínio, sempre em GRAMAS. ' +
    'Regra de ouro: água já limpa e azul usa SOMENTE cloro — não decante, não gaste tempo nem dinheiro à toa. ' +
    'Se houver metais (água verde ou azul transparente), NÃO use cloro: use peróxido e sequestrante de metais. ' +
    'Profundidade padrão: 1,30 m. Referência por m³: azul/cristalina (cloro 2, barrilha 0, sulfato 0); ' +
    'turva/leitosa (cloro 4, barrilha 8, sulfato 5); verde (cloro 8, barrilha 10, sulfato 5); ' +
    'escura/lamosa (cloro 8, barrilha 20, sulfato 40). ' +
    'Responda APENAS JSON: {"color":"azul|turva|verde|escura","reason":"curto",' +
    '"cloro":número,"barrilha":número,"sulfato":número,"text":"passo a passo em português, máximo 600 caracteres, em gramas"}. ' +
    'Nunca misture produtos no mesmo balde e lembre de conferir o rótulo.';

  // IA gratuita, sem chave e sem limite de uso (Pollinations): recebe a análise da foto.
  if (!config.apiKey) {
    try {
      const prompt = system + '\n\nDados reais: volume ' + b.liters + ' litros (' + b.m3 + ' m³). ' +
        'Cor detectada pela foto: ' + b.color + '. RGB médio da foto: ' + JSON.stringify(b.rgb || []) + '. ' +
        'Sugestão local: cloro ' + b.cloro + ' g, barrilha ' + b.barrilha + ' g, sulfato ' + b.sulfato + ' g. ' +
        'Responda APENAS o JSON pedido, sem texto antes ou depois.';
      const fr = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: prompt }], temperature: 0 })
      });
      if (fr.ok) {
        const fj = await fr.json();
        let t = (fj.choices && fj.choices[0] && fj.choices[0].message && fj.choices[0].message.content) || '';
        t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        try { sendJson(res, 200, JSON.parse(t)); }
        catch (e) { sendJson(res, 200, { text: t.slice(0, 600) }); }
        return;
      }
    } catch (e) { /* cai para a tabela local */ }
    sendJson(res, 200, { fallback: true, error: 'IA gratuita indisponível' });
    return;
  }

  try {
    const content = [
      { type: 'text', text: 'Volume: ' + b.liters + ' litros (' + b.m3 + ' m³). Cor sugerida: ' + b.color +
        '. Sugestão: cloro ' + b.cloro + ' g, barrilha ' + b.barrilha + ' g, sulfato ' + b.sulfato + ' g. Analise a foto e corrija se preciso.' }
    ];
    if (b.image && /^data:image\//.test(b.image)) {
      content.push({ type: 'image_url', image_url: { url: b.image, detail: 'low' } });
    }
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + config.apiKey },
      body: JSON.stringify({
        model: config.model || 'gpt-4o-mini',
        temperature: 0,
        messages: [{ role: 'system', content: system }, { role: 'user', content: content }]
      })
    });
    if (!r.ok) { sendJson(res, 200, { fallback: true, error: 'IA indisponível (' + r.status + ')' }); return; }
    const data = await r.json();
    let text = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const result = JSON.parse(text);
    sendJson(res, 200, result);
  } catch (e) {
    sendJson(res, 200, { fallback: true, error: e.message });
  }
}

// Fila de geração: o provedor gratuito permite 1 imagem a cada 45s.
// O servidor espera em segundo plano e o app acompanha o progresso sem erro de tempo limite.
const jobs = new Map();
let lastGenAt = 0;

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
    const buf = await generateImageBuffer(prompt, w, h);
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
  if (apiPath === '/api/dose') {
    if (req.method !== 'POST') { sendJson(res, 405, { error: 'Use POST' }); return; }
    handleDose(req, res);
    return;
  }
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
  const file = path.join(root, path.normalize(urlPath).replace(/^([.][.][\\/])+/, ''));

  if (!file.startsWith(root)) { res.writeHead(403).end('Acesso negado'); return; }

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
