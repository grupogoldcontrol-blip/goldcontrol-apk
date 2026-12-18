(function () {
  const SUPABASE_URL = 'https://' + 'ovchdkrufhgjajkhcspk' + '.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_85q3d3xKsQbLtcow9Wp4mQ_rKHLbI8M';

  let sbHeaders = {
    'apikey': SUPABASE_ANON_KEY
  };
  let vendedorAtual = null;
  let abaAtiva = 'inicio';
  let etapaFunilAtiva = 'CONTATO';
  let abaTarefasAtiva = 'PENDENTES';
  let buscaContato = '';
  let dadosCRM = { clientes: [], negocios: [], tarefas: [], historico: [] };

  // Captura automaticamente os cabeçalhos reais usados pelo próprio app
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init = {}) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('supabase.co') && init.headers) {
      if (init.headers instanceof Headers) {
        init.headers.forEach((v, k) => { if (k.toLowerCase() === 'apikey' || k.toLowerCase() === 'authorization') sbHeaders[k] = v; });
      } else {
        Object.keys(init.headers).forEach((k) => { if (k.toLowerCase() === 'apikey' || k.toLowerCase() === 'authorization') sbHeaders[k] = init.headers[k]; });
      }
      try { localStorage.setItem('gc_sb_headers_ok', JSON.stringify(sbHeaders)); } catch (e) {}
    }
    return origFetch(input, init);
  };

  let usuarioLogado = null;

  function criarBotaoAlternarModulo() {
    if (document.getElementById('gc-btn-ir-crm')) return;
    const btn = document.createElement('button');
    btn.id = 'gc-btn-ir-crm';
    btn.innerHTML = '💼 CRM Vendas';
    btn.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:99980;background:#1e3a8a;color:#fff;border:0;border-radius:50px;padding:10px 16px;font-size:13px;font-weight:bold;box-shadow:0 4px 12px rgba(0,0,0,.25);cursor:pointer;';
    btn.onclick = () => window.gcAlternarModoSistema('CRM');
    document.body.appendChild(btn);
  }

  window.gcAlternarModoSistema = (destino) => {
    const root = document.getElementById('gc-crm-root');
    if (destino === 'TECNICO') {
      if (root) root.style.display = 'none';
      return;
    }

    if (destino === 'CRM') {
      if (!usuarioLogado || usuarioLogado.eh_vendedor !== true) {
        alert('Acesso restrito: seu cadastro é apenas Técnico Operacional e não possui permissão para o CRM de Vendas.');
        return;
      }
      vendedorAtual = usuarioLogado;
      if (!root) {
        iniciarModuloVendedor();
      } else {
        root.style.display = 'flex';
        carregarDadosCRM();
      }
    }
  };

  async function verificarSessaoVendedorAtiva() {
    if (usuarioLogado || !document.body) return;
    const textoTela = (document.body.innerText || '').toUpperCase();
    if (!textoTela) return;

    try {
      const salvo = JSON.parse(localStorage.getItem('gc_sb_headers_ok') || '{}');
      if (salvo.apikey) Object.assign(sbHeaders, salvo);
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
          const authObj = JSON.parse(localStorage.getItem(k) || '{}');
          if (authObj && authObj.access_token) {
            sbHeaders['Authorization'] = 'Bearer ' + authObj.access_token;
          }
        }
      }
    } catch (e) {}

    try {
      const r = await origFetch(`${SUPABASE_URL}/rest/v1/tbtecnico?select=*`, {
        method: 'GET',
        headers: sbHeaders
      });
      if (r.ok) {
        const lista = await r.json();
        const achado = Array.isArray(lista) && lista.find((v) => v.nome && textoTela.includes(v.nome.trim().toUpperCase()));
        if (achado) {
          usuarioLogado = achado;
          criarBotaoAlternarModulo();
          if (achado.eh_vendedor === true) {
            vendedorAtual = achado;
            iniciarModuloVendedor();
          }
        }
      }
    } catch (e) {}
  }
  const timerVerificacao = setInterval(() => {
   if (usuarioLogado) { clearInterval(timerVerificacao); return; }
    verificarSessaoVendedorAtiva();
  }, 2000);
  function apiHeaders(prefer = 'return=representation') {
    return Object.assign({ 'Content-Type': 'application/json', 'Prefer': prefer }, sbHeaders);
  }

  function atualizarCacheLocalCRM(chavePrefixo, mutador) {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('gc_crm_cache_' + chavePrefixo)) {
          const arr = JSON.parse(localStorage.getItem(k) || '[]');
          if (Array.isArray(arr)) {
            const novoArr = mutador(arr);
            localStorage.setItem(k, JSON.stringify(novoArr));
          }
        }
      }
    } catch (e) {}
  }

  async function apiGet(path) {
    const cacheKey = 'gc_crm_cache_' + path.split('?')[0];
    try {
      if (!navigator.onLine) throw new Error('offline');
      const r = await origFetch(`${SUPABASE_URL}/rest/v1/${path}`, { method: 'GET', headers: apiHeaders() });
      if (r.ok) {
        const d = await r.json();
        try { localStorage.setItem(cacheKey, JSON.stringify(d)); } catch (e) {}
        return d;
      }
    } catch (e) {}
    try { return JSON.parse(localStorage.getItem(cacheKey) || '[]'); } catch (e) { return []; }
  }

  const FILA_CRM_KEY = 'gc_crm_fila_offline';
  let sincronizandoCRM = false;

  async function sincronizarFilaOfflineCRM() {
    if (!navigator.onLine || sincronizandoCRM) return;
    let fila = [];
    try { fila = JSON.parse(localStorage.getItem(FILA_CRM_KEY) || '[]'); } catch (e) {}
    if (!fila.length) return;

    sincronizandoCRM = true;
    const pendentes = [];
    const mapaIds = {};

    const aplicarMapa = (texto) => {
      let out = String(texto || '');
      Object.keys(mapaIds).forEach((tempId) => {
        out = out.split(String(tempId)).join(String(mapaIds[tempId]));
      });
      return out;
    };

    try {
      for (const item of fila) {
        try {
          const endpointReal = aplicarMapa(item.endpoint);
          const bodyReal = item.body ? JSON.parse(aplicarMapa(JSON.stringify(item.body))) : undefined;
          const res = await origFetch(`${SUPABASE_URL}/rest/v1/${endpointReal}`, {
            method: item.method,
            headers: apiHeaders(),
            body: bodyReal ? JSON.stringify(bodyReal) : undefined
          });
          if (!res.ok) {
            if (res.status >= 500) pendentes.push(Object.assign({}, item, { endpoint: endpointReal, body: bodyReal }));
          } else if (item.method === 'POST' && item.tempId) {
            try {
              const criado = await res.json();
              const reg = Array.isArray(criado) ? criado[0] : criado;
              const novoId = reg && (reg.idnegocio || reg.idcliente || reg.idtarefa);
              if (novoId) mapaIds[String(item.tempId)] = novoId;
            } catch (e) {}
          }
        } catch (e) {
          pendentes.push(item);
        }
      }
      try { localStorage.setItem(FILA_CRM_KEY, JSON.stringify(pendentes)); } catch (e) {}
    } finally {
      sincronizandoCRM = false;
    }
  }

  window.addEventListener('online', () => {
    sincronizarFilaOfflineCRM().then(() => carregarDadosCRM());
  });

  async function apiPost(table, body) {
    const enfileirar = () => {
      const tempId = Date.now();
      const registro = Object.assign({ idcliente: tempId, idnegocio: tempId, idtarefa: tempId, criado_em: new Date().toISOString() }, body);
      let fila = [];
      try { fila = JSON.parse(localStorage.getItem(FILA_CRM_KEY) || '[]'); } catch (e) {}
      fila.push({ method: 'POST', endpoint: table, body, tempId });
      try { localStorage.setItem(FILA_CRM_KEY, JSON.stringify(fila)); } catch (e) {}
      atualizarCacheLocalCRM(table, (arr) => [registro, ...arr]);
      if (table === 'tbcrm_negocio') dadosCRM.negocios = [registro, ...dadosCRM.negocios];
      if (table === 'tbcrm_tarefa') dadosCRM.tarefas = [registro, ...dadosCRM.tarefas];
      if (table === 'tbcrm_historico') dadosCRM.historico = [registro, ...dadosCRM.historico];
      if (table === 'tbcliente') dadosCRM.clientes = [registro, ...dadosCRM.clientes];
      return [registro];
    };
    if (!navigator.onLine) return enfileirar();
    try {
      const r = await origFetch(`${SUPABASE_URL}/rest/v1/${table}`, {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify(body)
      });
      if (r.ok) {
        const d = await r.json();
        return Array.isArray(d) ? d : [d];
      }
      return enfileirar();
    } catch (e) {
      return enfileirar();
    }
  }

  async function apiPatch(table, filter, body) {
    const aplicarLocal = () => {
      const mId = String(filter || '').match(/eq\.(\d+)/);
      const idAlvo = mId ? mId[1] : null;
      if (idAlvo) {
        atualizarCacheLocalCRM(table, (arr) => arr.map((x) => {
          const idItem = x.idnegocio || x.idtarefa || x.idcliente;
          return String(idItem) === idAlvo ? Object.assign({}, x, body) : x;
        }));
        if (table === 'tbcrm_negocio') dadosCRM.negocios = dadosCRM.negocios.map((x) => String(x.idnegocio) === idAlvo ? Object.assign({}, x, body) : x);
        if (table === 'tbcrm_tarefa') dadosCRM.tarefas = dadosCRM.tarefas.map((x) => String(x.idtarefa) === idAlvo ? Object.assign({}, x, body) : x);
        if (table === 'tbcliente') dadosCRM.clientes = dadosCRM.clientes.map((x) => String(x.idcliente) === idAlvo ? Object.assign({}, x, body) : x);
      }
    };
    const enfileirar = () => {
      aplicarLocal();
      let fila = [];
      try { fila = JSON.parse(localStorage.getItem(FILA_CRM_KEY) || '[]'); } catch (e) {}
      fila.push({ method: 'PATCH', endpoint: `${table}?${filter}`, body });
      try { localStorage.setItem(FILA_CRM_KEY, JSON.stringify(fila)); } catch (e) {}
      return true;
    };
    if (!navigator.onLine) return enfileirar();
    try {
      const r = await origFetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
        method: 'PATCH',
        headers: apiHeaders(),
        body: JSON.stringify(body)
      });
      if (r.ok) {
        aplicarLocal();
        return true;
      }
      return enfileirar();
    } catch (e) {
      return enfileirar();
    }
  }
  function moeda(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function dataBR(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  async function carregarDadosCRM() {
    if (!vendedorAtual) return;
    sincronizarFilaOfflineCRM();
    const [clientes, negocios, tarefas, historico, servicos] = await Promise.all([
      apiGet('tbcliente?select=idcliente,nome,fantasia,cpfcnpj,email,telefone,endereco,bairro,cidade,rota_mapa&order=nome.asc&limit=300'),
      apiGet(`tbcrm_negocio?idvendedor=eq.${vendedorAtual.idtecnico}&order=idnegocio.desc`),
      apiGet(`tbcrm_tarefa?idvendedor=eq.${vendedorAtual.idtecnico}&order=data_agendamento.asc`),
      apiGet(`tbcrm_historico?idvendedor=eq.${vendedorAtual.idtecnico}&order=criado_em.desc&limit=20`),
          apiGet('tbmodoaplicacao?select=*&order=descricao.asc')

    ]);
    dadosCRM = {
      clientes: clientes || [],
      negocios: negocios || [],
      tarefas: tarefas || [],
      historico: historico || [],
            servicos: (servicos || []).filter((s) => s.ativo !== false)
    };
    renderizarCRM();
  }
  window.carregarDadosCRM = async function () {
    const btnSync = document.getElementById('gc-btn-sync-crm');
    if (btnSync) { btnSync.style.transition = 'transform .6s ease'; btnSync.style.transform = 'rotate(360deg)'; }
    if (typeof window.syncQueue === 'function') { try { await window.syncQueue(); } catch (e) {} }
    await carregarDadosCRM();
    if (btnSync) setTimeout(() => { btnSync.style.transition = 'none'; btnSync.style.transform = 'rotate(0deg)'; }, 650);
    const toast = document.createElement('div');
    toast.textContent = '✓ Sincronizado com sucesso!';
    toast.style.cssText = 'position:fixed;top:68px;left:50%;transform:translateX(-50%);background:#111827;color:#fff;padding:8px 16px;border-radius:999px;font-size:12px;font-weight:bold;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,.25);';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2200);
  };
  function iniciarModuloVendedor() {
    if (!vendedorAtual || document.getElementById('gc-crm-root')) return;
    const root = document.createElement('div');
    root.id = 'gc-crm-root';
    root.style.cssText = 'position:fixed;inset:0;z-index:99990;background:#f3f4f6;display:flex;flex-direction:column;font-family:system-ui,-apple-system,sans-serif;color:#1f2937;';
    document.body.appendChild(root);
    carregarDadosCRM();
  }

  function nomeCliente(idcliente) {
    const c = dadosCRM.clientes.find((x) => String(x.idcliente) === String(idcliente));
    return c ? (c.fantasia || c.nome) : 'Cliente #' + (idcliente || '');
}

  function renderizarCRM() {
    const root = document.getElementById('gc-crm-root');
    if (!root) return;

    const pendentes = dadosCRM.tarefas.filter((t) => !t.concluida);
    const finalizadas = dadosCRM.tarefas.filter((t) => t.concluida);
    const hojeStr = new Date().toISOString().slice(0, 10);
    const tarefasHoje = pendentes.filter((t) => String(t.data_agendamento || '').slice(0, 10) === hojeStr);
    const dataHojeCurta = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');

    const cadastrados = dadosCRM.negocios.filter((n) => n.etapa === 'CONTATO');
    const emAndamento = dadosCRM.negocios.filter((n) => !['GANHO', 'PERDIDO'].includes(n.etapa));
    const ganhos = dadosCRM.negocios.filter((n) => n.etapa === 'GANHO');
    const perdidos = dadosCRM.negocios.filter((n) => n.etapa === 'PERDIDO');
    const somaValor = (arr) => arr.reduce((acc, n) => acc + (Number(n.valor_estimado) || 0), 0);

    let conteudo = '';

    if (abaAtiva === 'inicio') {
      conteudo = `
        <div style="padding:14px;display:flex;flex-direction:column;gap:16px;">
          <div style="background:#fff;border-radius:14px;padding:16px;box-shadow:0 1px 4px rgba(0,0,0,.06);">
            <div style="font-size:16px;font-weight:bold;color:#111827;">Tarefas para <span style="color:#15803d;">hoje</span></div>
            <div style="font-size:12px;color:#6b7280;margin-top:4px;">📅 ${dataHojeCurta} &nbsp;|&nbsp; ${tarefasHoje.length} tarefa(s)</div>
            <div style="text-align:center;padding:14px 0 6px;">
              ${tarefasHoje.length === 0 ? '<div style="font-size:13px;color:#4b5563;margin-bottom:8px;">Que tal agendar uma?</div>' : `<div style="font-size:13px;color:#15803d;font-weight:bold;margin-bottom:8px;">Você tem ${tarefasHoje.length} compromisso(s) hoje!</div>`}
              <button onclick="window.gcAbrirModalCRM('tarefa')" style="background:none;border:0;color:#15803d;font-weight:bold;font-size:14px;cursor:pointer;">+ Agendar tarefa</button>
            </div>
          </div>

          <div>
            <div style="font-size:15px;font-weight:bold;color:#111827;margin-bottom:8px;">Resumo do <span style="color:#15803d;">mês atual</span></div>
            <div style="font-size:12px;color:#6b7280;margin-bottom:8px;">Tarefas</div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
              <div onclick="window.gcAbrirTarefasFiltro('TODAS')" style="cursor:pointer;background:#fff;padding:12px 10px;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.06);border:1px solid #e5e7eb;">
                <div style="font-size:20px;font-weight:bold;color:#111827;">${pendentes.length}</div>
                <div style="font-size:12px;color:#4b5563;margin-top:4px;">Cadastradas</div>
              </div>
              <div onclick="window.gcAbrirTarefasFiltro('PENDENTES')" style="cursor:pointer;background:#fff;padding:12px 10px;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.06);border:1px solid #fecaca;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:20px;font-weight:bold;color:#dc2626;">${pendentes.length}</span>
                  <span style="color:#9ca3af;font-size:14px;">›</span>
                </div>
                <div style="font-size:12px;color:#4b5563;margin-top:4px;">Pendentes</div>
              </div>
              <div onclick="window.gcAbrirTarefasFiltro('FINALIZADAS')" style="cursor:pointer;background:#fff;padding:12px 10px;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.06);border:1px solid #bbf7d0;">
                <div style="font-size:20px;font-weight:bold;color:#15803d;">${finalizadas.length}</div>
                <div style="font-size:12px;color:#4b5563;margin-top:4px;">Finalizadas</div>
              </div>
            </div>
          </div>

          <div>
            <div style="font-size:13px;color:#4b5563;margin-bottom:8px;">Negócios do <strong style="color:#15803d;">Funil de Vendas</strong></div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              <div onclick="window.gcAbrirFunilEtapa('CONTATO')" style="cursor:pointer;background:#fff;border-radius:12px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;box-shadow:0 1px 3px rgba(0,0,0,.06);">
                <div style="display:flex;align-items:center;gap:12px;">
                  <span style="font-size:18px;font-weight:bold;color:#1f2937;min-width:28px;">${String(cadastrados.length).padStart(2, '0')}</span>
                  <div><div style="font-weight:bold;font-size:14px;color:#111827;">Cadastrado</div><div style="font-size:12px;color:#6b7280;">${moeda(somaValor(cadastrados))}</div></div>
                </div>
                <span style="color:#9ca3af;font-size:18px;">›</span>
              </div>
              <div onclick="window.gcAbrirFunilEtapa('PROPOSTA')" style="cursor:pointer;background:#fff;border-radius:12px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;box-shadow:0 1px 3px rgba(0,0,0,.06);">
                <div style="display:flex;align-items:center;gap:12px;">
                  <span style="font-size:18px;font-weight:bold;color:#1e3a8a;min-width:28px;">${String(emAndamento.length).padStart(2, '0')}</span>
                  <div><div style="font-weight:bold;font-size:14px;color:#111827;">Em andamento</div><div style="font-size:12px;color:#6b7280;">${moeda(somaValor(emAndamento))}</div></div>
                </div>
                <span style="color:#9ca3af;font-size:18px;">›</span>
              </div>
              <div onclick="window.gcAbrirFunilEtapa('GANHO')" style="cursor:pointer;background:#fff;border-radius:12px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;box-shadow:0 1px 3px rgba(0,0,0,.06);">
                <div style="display:flex;align-items:center;gap:12px;">
                  <span style="font-size:18px;font-weight:bold;color:#15803d;min-width:28px;">${String(ganhos.length).padStart(2, '0')}</span>
                  <div><div style="font-weight:bold;font-size:14px;color:#111827;">Ganho</div><div style="font-size:12px;color:#15803d;font-weight:bold;">${moeda(somaValor(ganhos))}</div></div>
                </div>
                <span style="color:#9ca3af;font-size:18px;">›</span>
              </div>
              <div onclick="window.gcAbrirFunilEtapa('PERDIDO')" style="cursor:pointer;background:#fff;border-radius:12px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;box-shadow:0 1px 3px rgba(0,0,0,.06);">
                <div style="display:flex;align-items:center;gap:12px;">
                  <span style="font-size:18px;font-weight:bold;color:#dc2626;min-width:28px;">${String(perdidos.length).padStart(2, '0')}</span>
                  <div><div style="font-weight:bold;font-size:14px;color:#111827;">Perdido</div><div style="font-size:12px;color:#dc2626;">${moeda(somaValor(perdidos))}</div></div>
                </div>
                <span style="color:#9ca3af;font-size:18px;">›</span>
              </div>
            </div>
          </div>

          <div>
            <div style="font-size:15px;font-weight:bold;color:#111827;margin-bottom:8px;">Últimas atividades adicionadas</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${dadosCRM.historico.slice(0, 3).map((h) => `
                <div style="background:#fff;border-radius:12px;padding:12px;box-shadow:0 1px 3px rgba(0,0,0,.06);font-size:12px;">
                  <div style="color:#6b7280;">${dataBR(h.criado_em)} • <strong style="color:#15803d;">${vendedorAtual.nome}</strong></div>
                  <div style="font-weight:bold;color:#111827;margin-top:4px;">${h.comentario}</div>
                  <div style="color:#4b5563;margin-top:3px;">🏢 ${nomeCliente(h.idcliente)}</div>
                </div>
              `).join('') || '<div style="background:#fff;border-radius:12px;padding:14px;font-size:12px;color:#9ca3af;">Nenhuma atividade registrada ainda.</div>'}
            </div>
            <div style="text-align:center;margin-top:10px;">
              <button onclick="window.gcAbrirTarefasFiltro('FINALIZADAS')" style="background:none;border:0;color:#15803d;font-weight:bold;font-size:13px;cursor:pointer;">Ver todas →</button>
            </div>
          </div>

          <div>
            <div style="font-size:15px;font-weight:bold;color:#111827;margin-bottom:8px;">Mapa de clientes</div>
            <div style="background:#e5e7eb;border-radius:14px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.08);">
              <div style="height:90px;background:linear-gradient(135deg,#dcfce7 0%,#dbeafe 50%,#fef9c3 100%);display:flex;align-items:center;justify-content:center;font-size:28px;">📍 🗺️ 📍</div>
              <button onclick="window.gcAbrirMapaClientesCRM()" style="width:100%;background:#fff;border:0;border-top:1px solid #e5e7eb;padding:12px;color:#15803d;font-weight:bold;font-size:13px;cursor:pointer;">🧭 Visualize seus clientes no mapa</button>
            </div>
          </div>
        </div>`;
    } else if (abaAtiva === 'tarefas') {
      const lista = abaTarefasAtiva === 'FINALIZADAS' ? finalizadas : pendentes;
      conteudo = `
        <div style="padding:14px;">
          <div style="display:flex;gap:6px;margin-bottom:12px;">
            <button onclick="window.gcMudarAbaTarefas('TODAS')" style="flex:1;padding:8px;border-radius:8px;border:0;font-weight:bold;font-size:12px;background:${abaTarefasAtiva === 'TODAS' ? '#1e40af' : '#e5e7eb'};color:${abaTarefasAtiva === 'TODAS' ? '#fff' : '#374151'};">Cadastradas (${pendentes.length})</button>
            <button onclick="window.gcMudarAbaTarefas('PENDENTES')" style="flex:1;padding:8px;border-radius:8px;border:0;font-weight:bold;font-size:12px;background:${abaTarefasAtiva === 'PENDENTES' ? '#dc2626' : '#e5e7eb'};color:${abaTarefasAtiva === 'PENDENTES' ? '#fff' : '#374151'};">Pendentes (${pendentes.length})</button>
            <button onclick="window.gcMudarAbaTarefas('FINALIZADAS')" style="flex:1;padding:8px;border-radius:8px;border:0;font-weight:bold;font-size:12px;background:${abaTarefasAtiva === 'FINALIZADAS' ? '#15803d' : '#e5e7eb'};color:${abaTarefasAtiva === 'FINALIZADAS' ? '#fff' : '#374151'};">Finalizadas (${finalizadas.length})</button>
          </div>
          ${lista.map((t) => `
            <div style="background:#fff;border-radius:10px;padding:12px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,.06);border-left:4px solid ${t.concluida ? '#15803d' : '#eab308'};">
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#6b7280;">
                <span><strong>${t.tipo}</strong> • Prazo: ${dataBR(t.data_agendamento)}</span>
                ${t.concluida ? '<span style="color:#15803d;font-weight:bold;">✓ Enviada / Feita</span>' : '<span style="color:#d97706;font-weight:bold;">⏳ Pendente</span>'}
              </div>
              <div style="font-weight:bold;font-size:14px;margin-top:4px;color:#111827;">${nomeCliente(t.idcliente)}</div>
              ${t.descricao ? `<div style="font-size:12px;color:#4b5563;margin-top:4px;">${t.descricao}</div>` : ''}
              <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
                <button onclick="window.gcTracarRotaVisitaCRM(${t.idcliente})" style="background:#fef3c7;color:#92400e;border:1px solid #fde68a;border-radius:8px;padding:8px 10px;font-size:12px;font-weight:bold;cursor:pointer;">🧭 Rota</button>
                ${!t.concluida ? `<button onclick="window.gcAbrirReagendarTarefaCRM(${t.idtarefa}, '${t.data_agendamento || ''}')" style="background:#f3f4f6;color:#1f2937;border:1px solid #d1d5db;border-radius:8px;padding:8px 10px;font-size:12px;font-weight:bold;cursor:pointer;">📅 Reagendar</button>` : ''}
                <button onclick="window.gcAbrirDecisaoTarefaCRM(${t.idtarefa}, ${t.idcliente})" style="flex:1;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:bold;cursor:pointer;">📊 Definir Etapa / Proposta</button>
              </div>
            </div>
          `).join('') || '<div style="text-align:center;color:#9ca3af;padding:30px;">Nenhuma tarefa nesta aba.</div>'}
        </div>`;
    } else if (abaAtiva === 'contatos') {
      const filtrados = dadosCRM.clientes.filter((c) => !buscaContato || ((c.nome || '') + ' ' + (c.fantasia || '') + ' ' + (c.cpfcnpj || '')).toLowerCase().includes(buscaContato.toLowerCase()));
      conteudo = `
        <div style="padding:14px;padding-bottom:60px;">
          <div style="display:flex;gap:8px;margin-bottom:12px;">
            <input id="gc-busca-cli" value="${buscaContato}" oninput="window.gcFiltrarClientes(this.value)" placeholder="Buscar cliente Gold Control / Lead..." style="flex:1;padding:10px;border-radius:8px;border:1px solid #d1d5db;font-size:14px;">
            <button onclick="window.gcAbrirModalCRM('cliente')" style="background:#15803d;color:#fff;border:0;border-radius:8px;padding:0 14px;font-weight:bold;font-size:13px;">+ Novo</button>
          </div>
          ${filtrados.slice(0, 80).map((c) => `
            <div style="background:#fff;border-radius:10px;padding:12px;margin-bottom:8px;box-shadow:0 1px 2px rgba(0,0,0,.05);">
              <div style="font-weight:bold;font-size:14px;">${c.fantasia || c.nome}</div>
              <div style="font-size:12px;color:#6b7280;margin-top:2px;">${c.cpfcnpj || 'Sem CNPJ/CPF'} • ${c.cidade || ''}</div>
              <div style="display:flex;gap:8px;margin-top:8px;">
                <button onclick="window.gcAbrirModalCRM('negocio', ${c.idcliente})" style="background:#eff6ff;color:#1e3a8a;border:1px solid #bfdbfe;border-radius:6px;padding:5px 10px;font-size:11px;font-weight:bold;">+ Proposta</button>
                <button onclick="window.gcAbrirModalCRM('tarefa', ${c.idcliente})" style="background:#f0fdf4;color:#15803d;border:1px solid #bbf7d0;border-radius:6px;padding:5px 10px;font-size:11px;font-weight:bold;">+ Visita</button>
                ${c.rota_mapa ? `<button onclick="window.gcTracarRotaVisitaCRM(${c.idcliente})" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:6px;padding:5px 10px;font-size:11px;font-weight:bold;cursor:pointer;">🧭 Rota</button>` : ''}

              </div>
            </div>
          `).join('') || '<div style="text-align:center;color:#9ca3af;padding:24px;">Nenhum contato encontrado.</div>'}
        </div>`;
    } else if (abaAtiva === 'negocios') {
      const etapas = [
        { id: 'CONTATO', label: 'Contato' },
        { id: 'PROPOSTA', label: 'Proposta' },
        { id: 'GANHO', label: 'Ganho' },
        { id: 'PERDIDO', label: 'Perdido' }
      ];
      const listaNeg = dadosCRM.negocios
      .filter((n) => n.etapa === etapaFunilAtiva)
      .sort((a, b) => Number(b.idnegocio || b.id || 0) - Number(a.idnegocio || a.id || 0));
      conteudo = `
        <div style="padding:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong style="font-size:15px;">Funil de Vendas</strong>
            <button onclick="window.gcAbrirModalCRM('negocio')" style="background:#15803d;color:#fff;border:0;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:bold;">+ Nova Proposta</button>
          </div>
          <div style="display:flex;gap:6px;overflow-x:auto;margin-bottom:12px;">
            ${etapas.map((et) => `
              <button onclick="window.gcMudarEtapaFunil('${et.id}')" style="flex:1;padding:8px 6px;border-radius:8px;border:0;font-size:12px;font-weight:bold;background:${etapaFunilAtiva === et.id ? '#1e3a8a' : '#e5e7eb'};color:${etapaFunilAtiva === et.id ? '#fff' : '#374151'};">${et.label}</button>
            `).join('')}
          </div>
          ${listaNeg.map((n) => `
            <div style="background:#fff;border-radius:10px;padding:12px;margin-bottom:10px;box-shadow:0 1px 3px rgba(0,0,0,.07);">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                <div style="font-weight:bold;font-size:14px;color:#111827;">${n.titulo}</div>
                <span style="font-size:10px;padding:2px 6px;border-radius:999px;background:#f3f4f6;color:#374151;font-weight:bold;white-space:nowrap;">${n.tipo_documento === 'VISTORIA' ? 'Vistoria' : 'Proposta'}</span>
              </div>
              <div style="font-size:12px;color:#6b7280;margin-top:2px;">${nomeCliente(n.idcliente)}</div>
              ${n.hora_inicio ? `<div style="font-size:11px;color:#4b5563;margin-top:3px;">⏱️ Início: ${dataBR(n.hora_inicio)}${n.hora_fim ? ' • Fim: ' + dataBR(n.hora_fim) : ''}</div>` : ''}
              ${n.nome_assinante ? `<div style="font-size:11px;color:#15803d;margin-top:2px;">✍️ Assinado por: <strong>${n.nome_assinante}</strong></div>` : ''}
              <div style="font-size:14px;font-weight:bold;color:#15803d;margin-top:6px;">${moeda(n.valor_estimado)}</div>
              <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
                <button onclick="window.gcTracarRotaVisitaCRM(${n.idcliente})" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:bold;">🧭 Rota</button>
                <button onclick="window.gcAbrirArquivosNegocioCRM(${n.idnegocio})" style="background:#f3f4f6;color:#111827;border:1px solid #d1d5db;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:bold;">📁 Arquivos</button>
                ${n.etapa === 'CONTATO' ? `<button onclick="window.gcAbrirModalCRM('negocio', ${n.idcliente}, ${n.idnegocio})" style="background:#fef3c7;color:#92400e;border:1px solid #fde68a;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:bold;">📄 Gerar Proposta</button>` : ''}
                ${n.etapa === 'PROPOSTA' ? `
                  <button onclick="window.gcAbrirVistoriaPropostaCRM(${n.idnegocio}, ${n.idcliente})" style="background:#eff6ff;color:#1e40af;border:1px solid #bfdbfe;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:bold;">✍️ Vistoria / Assinar</button>
                  <button onclick="window.gcAprovarPropostaGoldControl(${n.idnegocio})" style="flex:1;background:#15803d;color:#fff;border:0;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:bold;">✓ Ganho → Gold Control</button>
                  <button onclick="window.gcMarcarPerdido(${n.idnegocio})" style="background:#fee2e2;color:#991b1b;border:0;border-radius:8px;padding:7px 10px;font-size:12px;font-weight:bold;">✕ Perdido</button>
                ` : n.etapa === 'PERDIDO' ? `
                  <button onclick="window.gcVoltarParaContatoCRM(${n.idnegocio})" style="flex:1;background:#fef3c7;color:#92400e;border:1px solid #fde68a;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:bold;">↩️ Voltar para Contato</button>
                ` : n.etapa === 'GANHO' ? `
                  <div style="flex:1;align-self:center;font-size:11px;color:#15803d;font-weight:bold;">✓ Enviado Gold Control</div>
                ` : ''}
              </div>
            </div>
          `).join('') || '<div style="text-align:center;color:#9ca3af;padding:30px;">Nenhum negócio nesta etapa.</div>'}
        </div>`;
    }

    const tarjaMapaContatos = abaAtiva === 'contatos' ? `
      <div onclick="window.gcAbrirMapaClientesCRM()" style="position:fixed;bottom:62px;left:0;right:0;height:46px;background:#1e3a8a;color:#fff;display:flex;align-items:center;justify-content:center;gap:10px;font-weight:bold;font-size:14px;letter-spacing:.4px;cursor:pointer;z-index:99991;box-shadow:0 -2px 8px rgba(0,0,0,.15);">
        <span>🗺️</span>
        <span>VISUALIZAR NO MAPA</span>
      </div>` : '';

    root.innerHTML = `
      <div style="background:#15803d;color:#fff;padding:10px 14px;display:grid;grid-template-columns:44px 1fr 44px;align-items:center;">
        <button onclick="window.gcAbrirMenuLateralCRM(true)" style="background:none;border:0;color:#fff;font-size:24px;cursor:pointer;text-align:left;padding:4px;">☰</button>
        <div style="text-align:center;">
          <div style="font-weight:bold;font-size:16px;letter-spacing:.3px;">Gold Control CRM</div>
          <div style="font-size:11px;opacity:.92;">Vendedor: ${vendedorAtual.nome}</div>
        </div>
        <button id="gc-btn-sync-crm" onclick="window.carregarDadosCRM()" title="Sincronizar" style="background:none;border:0;color:#fff;font-size:21px;font-weight:bold;cursor:pointer;text-align:right;padding:4px;">↻</button>
      </div>
      <div id="gc-crm-drawer" onclick="if(event.target===this)window.gcAbrirMenuLateralCRM(false)" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99998;">
        <div style="width:270px;max-width:80vw;height:100%;background:#fff;padding:20px 14px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:4px 0 20px rgba(0,0,0,.2);">
          <div>
            <div style="font-size:20px;font-weight:bold;color:#15803d;padding:4px 10px 14px;border-bottom:1px solid #f3f4f6;">Menu Gold Control</div>
            <div style="display:flex;flex-direction:column;gap:4px;margin-top:12px;">
              <button onclick="window.gcAbrirMenuLateralCRM(false);window.gcNavegarCRM('inicio')" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:${abaAtiva === 'inicio' ? '#f0fdf4' : 'transparent'};color:${abaAtiva === 'inicio' ? '#15803d' : '#1f2937'};font-weight:bold;font-size:14px;text-align:left;">🏠 Início</button>
              <button onclick="window.gcAbrirMenuLateralCRM(false);window.gcNavegarCRM('tarefas')" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:${abaAtiva === 'tarefas' ? '#f0fdf4' : 'transparent'};color:${abaAtiva === 'tarefas' ? '#15803d' : '#1f2937'};font-weight:bold;font-size:14px;text-align:left;">☑️ Tarefas</button>
              <button onclick="window.gcAbrirMenuLateralCRM(false);window.gcNavegarCRM('contatos')" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:${abaAtiva === 'contatos' ? '#f0fdf4' : 'transparent'};color:${abaAtiva === 'contatos' ? '#15803d' : '#1f2937'};font-weight:bold;font-size:14px;text-align:left;">👥 Contatos</button>
              <button onclick="window.gcAbrirMenuLateralCRM(false);window.gcNavegarCRM('negocios')" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:${abaAtiva === 'negocios' ? '#f0fdf4' : 'transparent'};color:${abaAtiva === 'negocios' ? '#15803d' : '#1f2937'};font-weight:bold;font-size:14px;text-align:left;">💰 Negócios</button>
            </div>
            <div style="border-top:1px solid #e5e7eb;margin:14px 0;"></div>
            <div style="display:flex;flex-direction:column;gap:4px;">
              <button onclick="window.gcAbrirMenuLateralCRM(false);window.gcAbrirConfigSomToqueCRM()" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:transparent;color:#374151;font-size:14px;text-align:left;">⚙️ Som / Toque</button>
              <button onclick="window.gcAbrirMenuLateralCRM(false);window.gcAlternarModoSistema('TECNICO')" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:transparent;color:#1e3a8a;font-weight:bold;font-size:14px;text-align:left;">🔧 Modo Técnico</button>
              <button onclick="window.gcAbrirMenuLateralCRM(false);carregarDadosCRM()" style="display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:transparent;color:#374151;font-size:14px;text-align:left;">🔄 Sincronizar</button>
            </div>
          </div>
          <div style="border-top:1px solid #e5e7eb;padding-top:12px;">
            <button onclick="window.gcSairDoSistemaCRM()" style="width:100%;display:flex;align-items:center;gap:12px;padding:11px 12px;border:0;border-radius:10px;background:#fef2f2;color:#dc2626;font-weight:bold;font-size:14px;text-align:left;">🚪 Sair da sua conta</button>
          </div>
        </div>
      </div>

      <div style="flex:1;overflow-y:auto;padding-bottom:75px;">${conteudo}</div>
      ${tarjaMapaContatos}
      <div style="position:fixed;bottom:0;left:0;right:0;height:62px;background:#fff;border-top:1px solid #e5e7eb;display:grid;grid-template-columns:1fr 1fr 56px 1fr 1fr;align-items:center;text-align:center;">
        <button onclick="window.gcNavegarCRM('inicio')" style="border:0;background:none;font-size:11px;font-weight:bold;color:${abaAtiva === 'inicio' ? '#15803d' : '#6b7280'};">Início</button>
        <button onclick="window.gcNavegarCRM('tarefas')" style="border:0;background:none;font-size:11px;font-weight:bold;color:${abaAtiva === 'tarefas' ? '#15803d' : '#6b7280'};">Tarefas</button>
        <button onclick="window.gcAbrirModalCRM('rapido')" style="width:46px;height:46px;margin:0 auto;border-radius:50%;border:0;background:#15803d;color:#fff;font-size:24px;font-weight:bold;box-shadow:0 4px 10px rgba(21,128,61,.4);">+</button>
        <button onclick="window.gcNavegarCRM('contatos')" style="border:0;background:none;font-size:11px;font-weight:bold;color:${abaAtiva === 'contatos' ? '#15803d' : '#6b7280'};">Contatos</button>
        <button onclick="window.gcNavegarCRM('negocios')" style="border:0;background:none;font-size:11px;font-weight:bold;color:${abaAtiva === 'negocios' ? '#15803d' : '#6b7280'};">Negócios</button>
      </div>
      <div id="gc-crm-modal-area"></div>
    `;
  }

  window.gcAbrirMenuLateralCRM = (abrir) => {
    const el = document.getElementById('gc-crm-drawer');
    if (el) el.style.display = abrir ? 'block' : 'none';
  };

  window.gcAbrirTarefasFiltro = (aba) => {
    abaAtiva = 'tarefas';
    abaTarefasAtiva = aba;
    renderizarCRM();
  };
  window.gcAbrirFunilEtapa = (etapa) => {
    abaAtiva = 'negocios';
    etapaFunilAtiva = etapa;
    renderizarCRM();
  };
  window.gcTracarRotaVisitaCRM = async (idcliente) => {
    let cli = dadosCRM.clientes.find((c) => String(c.idcliente) === String(idcliente));
    if (navigator.onLine) {
      try {
        const res = await apiGet(`tbcliente?idcliente=eq.${encodeURIComponent(idcliente)}&select=idcliente,nome,fantasia,endereco,bairro,cidade,rota_mapa`);
        if (Array.isArray(res) && res.length > 0) cli = res[0];
      } catch (e) {}
    }
    if (!cli) {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('gc_cache_') && k.includes('/tbcliente')) {
          try {
            const lista = JSON.parse(localStorage.getItem(k) || '[]');
            if (Array.isArray(lista)) {
              const achado = lista.find((x) => String(x.idcliente) === String(idcliente));
              if (achado) { cli = achado; break; }
            }
          } catch (e) {}
        }
      }
    }
    if (!cli) return alert('Cliente não encontrado.');

    const dmsParaDecimal = (g, m, s, h) => {
      let dec = parseFloat(g) + parseFloat(m) / 60 + parseFloat(s) / 3600;
      if (h === 'S' || h === 'W' || h === 'O') dec = -Math.abs(dec);
      return dec;
    };
    const parseCoordenadas = (texto) => {
      if (!texto || typeof texto !== 'string') return null;
      let str; try { str = decodeURIComponent(texto).trim(); } catch (e) { str = texto.trim(); }
      const dec = str.match(/(-?\d{1,2}\.\d{3,})\s*[,\s]\s*(-?\d{1,3}\.\d{3,})/);
      if (dec) {
        const lat = parseFloat(dec[1]), lng = parseFloat(dec[2]);
        if (!isNaN(lat) && !isNaN(lng) && !(lat === 0 && lng === 0)) return { lat, lng };
      }
      const dms = str.match(/(\d{1,3})°(\d{1,2})'(\d{1,2}(?:\.\d+)?)"?\s*([NSns])\s*[,\s]*(\d{1,3})°(\d{1,2})'(\d{1,2}(?:\.\d+)?)"?\s*([WEOweo])/i);
      if (dms) {
        const lat = dmsParaDecimal(dms[1], dms[2], dms[3], dms[4].toUpperCase());
        const lng = dmsParaDecimal(dms[5], dms[6], dms[7], dms[8].toUpperCase());
        if (!isNaN(lat) && !isNaN(lng)) return { lat, lng };
      }
      return null;
    };

    const rotaBruta = cli.rota_mapa ? String(cli.rota_mapa).trim() : '';
    const coordSalva = rotaBruta ? parseCoordenadas(rotaBruta) : null;

    if (!coordSalva) {
      if (!navigator.geolocation) return alert('GPS não suportado neste dispositivo.');
      let modal = document.getElementById('gc-gps-progress');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'gc-gps-progress';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;font-family:Arial,sans-serif;';
        modal.innerHTML = '<div style="background:#fff;border-radius:12px;padding:20px;max-width:360px;width:100%;text-align:center"><div style="font-size:18px;font-weight:bold;color:#1e3a8a;margin-bottom:8px">Localização GPS</div><div id="gc-gps-progress-msg" style="font-size:14px;color:#374151">Registrando localização exata do vendedor...</div></div>';
        document.body.appendChild(modal);
      }
      try {
        const gps = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
            reject,
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
          );
        });
        const coordPura = `${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)}`;
        cli.rota_mapa = coordPura;
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('gc_cache_') && k.includes('/tbcliente')) {
            try {
              const a = JSON.parse(localStorage.getItem(k) || '[]');
              if (Array.isArray(a)) {
                let changed = false;
                a.forEach((c) => { if (String(c.idcliente) === String(idcliente)) { c.rota_mapa = coordPura; changed = true; } });
                if (changed) localStorage.setItem(k, JSON.stringify(a));
              }
            } catch (e) {}
          }
        }
        if (typeof apiPatch === 'function') {
                   await apiPatch('tbcliente', `idcliente=eq.${encodeURIComponent(idcliente)}`, { rota_mapa: coordPura });
        }
        if (modal) modal.remove();
        alert(`Localização registrada com sucesso: ${coordPura}`);
      } catch (err) {
        if (modal) modal.remove();
        alert('Não foi possível obter ou registrar o GPS. Verifique a localização e a conexão.');
      }
      return;
    }

    const dest = `${coordSalva.lat},${coordSalva.lng}`;
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      window.location.href = `geo:${dest}?q=${dest}`;
    } else {
      window.open('https://www.google.' + `com/maps/search/?api=1&query=${encodeURIComponent(dest)}`, '_blank');
    }
  };
  window.gcAbrirDecisaoTarefaCRM = (idtarefa, idcliente) => {
    const area = document.getElementById('gc-crm-modal-area');
    if (!area) return;
    area.innerHTML = `
      <div onclick="if(event.target===this)document.getElementById('gc-crm-modal-area').innerHTML=''" style="position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:99996;display:flex;align-items:center;justify-content:center;padding:16px;">
        <div style="background:#fff;border-radius:14px;padding:18px;width:100%;max-width:400px;">
          <strong style="font-size:16px;color:#111827;display:block;margin-bottom:4px;">Decisão da Visita / Tarefa</strong>
          <div style="font-size:12px;color:#6b7280;margin-bottom:14px;">Cliente: <strong>${nomeCliente(idcliente)}</strong></div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button onclick="window.gcFinalizarTarefaMoverCRM(${idtarefa}, ${idcliente}, 'PROPOSTA')" style="padding:12px;border-radius:10px;border:0;background:#15803d;color:#fff;font-weight:bold;text-align:left;cursor:pointer;">📄 Concluir Visita e Gerar Proposta</button>
            <button onclick="window.gcFinalizarTarefaMoverCRM(${idtarefa}, ${idcliente}, 'CONTATO')" style="padding:12px;border-radius:10px;border:1px solid #bfdbfe;background:#eff6ff;color:#1e3a8a;font-weight:bold;text-align:left;cursor:pointer;">📞 Concluir e Manter em Contato</button>
            <button onclick="window.gcFinalizarTarefaMoverCRM(${idtarefa}, ${idcliente}, 'CONCLUIR')" style="padding:12px;border-radius:10px;border:1px solid #d1d5db;background:#f9fafb;color:#374151;font-weight:bold;text-align:left;cursor:pointer;">✓ Apenas Marcar como Feita / Enviada</button>
            <button onclick="document.getElementById('gc-crm-modal-area').innerHTML=''" style="padding:10px;border-radius:10px;border:0;background:transparent;color:#6b7280;font-weight:bold;cursor:pointer;">Cancelar</button>
          </div>
        </div>
      </div>`;
  };

  window.gcFinalizarTarefaMoverCRM = async (idtarefa, idcliente, acao) => {
    const area = document.getElementById('gc-crm-modal-area');
    if (area) area.innerHTML = '';
    const tarefaOrig = (dadosCRM.tarefas || []).find((t) => String(t.idtarefa) === String(idtarefa)) || null;
    try {
      await apiPost('tbcrm_historico', {
        idcliente,
        idvendedor: vendedorAtual.idtecnico,
        tipo: 'VISITA',
        comentario: `Tarefa encaminhada no percurso (${acao})`
      });

      if (acao === 'PROPOSTA' || acao === 'CONTATO') {
        dadosCRM.tarefas = dadosCRM.tarefas.filter((t) => String(t.idtarefa) !== String(idtarefa));
        atualizarCacheLocalCRM('tbcrm_tarefa', (arr) => arr.filter((t) => String(t.idtarefa) !== String(idtarefa)));
        if (navigator.onLine) {
          try {
            await origFetch(`${SUPABASE_URL}/rest/v1/tbcrm_tarefa?idtarefa=eq.${idtarefa}`, {
              method: 'DELETE',
              headers: sbHeaders
            });
          } catch (e) {
            let fila = [];
            try { fila = JSON.parse(localStorage.getItem(FILA_CRM_KEY) || '[]'); } catch (err) {}
            fila.push({ method: 'DELETE', endpoint: `tbcrm_tarefa?idtarefa=eq.${idtarefa}` });
            try { localStorage.setItem(FILA_CRM_KEY, JSON.stringify(fila)); } catch (err) {}
          }
        } else {
          let fila = [];
          try { fila = JSON.parse(localStorage.getItem(FILA_CRM_KEY) || '[]'); } catch (err) {}
          fila.push({ method: 'DELETE', endpoint: `tbcrm_tarefa?idtarefa=eq.${idtarefa}` });
          try { localStorage.setItem(FILA_CRM_KEY, JSON.stringify(fila)); } catch (err) {}
        }
      } else {
        await apiPatch('tbcrm_tarefa', `idtarefa=eq.${idtarefa}`, {
          concluida: true,
          data_conclusao: new Date().toISOString()
        });
      }
      if (navigator.onLine) await carregarDadosCRM();
      else renderizarCRM();
   if (acao === 'PROPOSTA') {
  window._gcPrePropostaSGAE = tarefaOrig ? {
    idnegocio: '',
    idos_sgae: tarefaOrig.idos_sgae || '',
    tipo_documento: 'ORCAMENTO',
    titulo: tarefaOrig.servico || tarefaOrig.descricao || ('Proposta - ' + nomeCliente(idcliente)),
    valor_estimado: Number(tarefaOrig.valor || tarefaOrig.valor_estimado || 0),
    servicos_interesse: JSON.stringify({
      idos_sgae: tarefaOrig.idos_sgae || '',
      detalhes: tarefaOrig.descricao || '',
      obs: [
        tarefaOrig.idos_sgae ? ('OS SGAE #' + tarefaOrig.idos_sgae) : '',
        tarefaOrig.descricao || '',
        tarefaOrig.observacao || tarefaOrig.obs || ''
      ].filter(Boolean).join(' | ')
    })
  } : null;

  window.gcAbrirModalCRM('negocio', idcliente);
} else if (acao === 'CONTATO') {
        await apiPost('tbcrm_negocio', {
          idempresa: vendedorAtual.idempresa || 1,
          idcliente,
          idvendedor: vendedorAtual.idtecnico,
          titulo: `Contato comercial - ${nomeCliente(idcliente)}`,
          valor_estimado: 0,
          etapa: 'CONTATO'
        });
        window.gcAbrirFunilEtapa('CONTATO');
      }
    } finally {
      document.querySelectorAll('#gc-gps-progress, #gc-foto-editor-modal, #gc-assinatura-fullscreen').forEach((el) => el.remove());
    }
  };
      window.gcAbrirReagendarTarefaCRM = (idtarefa, dataAtualIso) => {
    const area = document.getElementById('gc-crm-modal-area');
    if (!area) return;
    let valorInput = new Date().toISOString().slice(0, 16);
    if (dataAtualIso) {
      const d = new Date(dataAtualIso);
      if (!isNaN(d.getTime())) {
        const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
        valorInput = local.toISOString().slice(0, 16);
      }
    }
    area.innerHTML = `
      <div onclick="if(event.target===this)document.getElementById('gc-crm-modal-area').innerHTML=''" style="position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:99996;display:flex;align-items:center;justify-content:center;padding:16px;">
        <div style="background:#fff;border-radius:14px;padding:18px;width:100%;max-width:380px;">
          <strong style="font-size:16px;color:#111827;display:block;margin-bottom:6px;">📅 Reagendar Tarefa / Visita</strong>
          <div style="font-size:12px;color:#6b7280;margin-bottom:12px;">Escolha a nova data e horário no calendário:</div>
          <input id="crm-reagendar-data" type="datetime-local" value="${valorInput}" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #d1d5db;border-radius:8px;font-size:14px;margin-bottom:14px;">
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button onclick="document.getElementById('gc-crm-modal-area').innerHTML=''" style="padding:10px 14px;border-radius:8px;border:1px solid #d1d5db;background:#f3f4f6;font-weight:bold;">Cancelar</button>
            <button onclick="window.gcSalvarReagendamentoCRM(${idtarefa})" style="padding:10px 16px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;">Salvar Nova Data</button>
          </div>
        </div>
      </div>`;
  };

  window.gcSalvarReagendamentoCRM = async (idtarefa) => {
    const campo = document.getElementById('crm-reagendar-data');
    if (!campo || !campo.value) return alert('Selecione a nova data no calendário.');
    const novaDataIso = new Date(campo.value).toISOString();
    const t = dadosCRM.tarefas.find((x) => x.idtarefa === idtarefa);
    await apiPatch('tbcrm_tarefa', `idtarefa=eq.${idtarefa}`, { data_agendamento: novaDataIso });
    if (t) {
      await apiPost('tbcrm_historico', {
        idcliente: t.idcliente,
        idvendedor: vendedorAtual.idtecnico,
        tipo: 'REAGENDAMENTO',
        comentario: `Tarefa reagendada para ${dataBR(novaDataIso)}.`
      });
    }
    document.getElementById('gc-crm-modal-area').innerHTML = '';
    carregarDadosCRM();
  };
  window.gcAbrirMapaClientesCRM = () => {
    const area = document.getElementById('gc-crm-modal-area');
    if (!area) return;

    const hojeStr = new Date().toISOString().slice(0, 10);
    const visitasHoje = dadosCRM.tarefas.filter((t) => !t.concluida && String(t.data_agendamento || '').slice(0, 10) === hojeStr);
    const comCoords = dadosCRM.clientes.filter((c) => c.rota_mapa && /-?\d+\.\d+\s*,\s*-?\d+\.\d+/.test(String(c.rota_mapa)));

    area.innerHTML = `
      <div style="position:fixed;inset:0;background:#fff;z-index:99997;display:flex;flex-direction:column;">
        <div style="background:#15803d;color:#fff;padding:12px 16px;display:flex;align-items:center;gap:14px;">
          <button onclick="document.getElementById('gc-crm-modal-area').innerHTML=''" style="background:none;border:0;color:#fff;font-size:22px;font-weight:bold;cursor:pointer;">←</button>
          <div style="font-size:17px;font-weight:bold;">Mapa (${comCoords.length} clientes)</div>
        </div>
        <div style="position:relative;flex:1;">
          <div id="gc-mapa-leaflet" style="width:100%;height:100%;"></div>
          <button id="gc-btn-minha-pos" title="Minha localização" style="position:absolute;top:14px;right:14px;z-index:1000;width:42px;height:42px;border-radius:8px;border:1px solid #d1d5db;background:#fff;font-size:20px;box-shadow:0 2px 6px rgba(0,0,0,.2);cursor:pointer;">◎</button>
        </div>
        <div style="background:#fff;border-top:1px solid #e5e7eb;padding:12px 16px;max-height:140px;overflow-y:auto;">
          <div style="font-weight:bold;font-size:15px;color:#111827;margin-bottom:6px;">Visitas de hoje (${visitasHoje.length})</div>
          ${visitasHoje.map((v) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #f3f4f6;font-size:12px;">
              <span>📍 <strong>${nomeCliente(v.idcliente)}</strong></span>
              <button onclick="window.gcTraçarRotaVisitaCRM(${v.idcliente})" style="background:#eff6ff;color:#1d4ed8;border:0;border-radius:6px;padding:4px 8px;font-weight:bold;">🧭 Rota</button>
            </div>
          `).join('') || '<div style="font-size:12px;color:#6b7280;">Nenhuma visita agendada para hoje.</div>'}
        </div>
      </div>`;

    const inicializarLeaflet = () => {
      const L = window.L;
      const centroPadrao = [-18.4233, -47.2003];
      const map = L.map('gc-mapa-leaflet').setView(centroPadrao, 14);
      const tileUrl = 'https://' + '{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
      L.tileLayer(tileUrl, { attribution: '© OpenStreetMap' }).addTo(map);

      const bounds = [];
      comCoords.forEach((c) => {
        const m = String(c.rota_mapa).match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
        if (!m) return;
        const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
        bounds.push([lat, lng]);
             const mapsUrl = 'https://google.com' + '/maps/dir/?api=1&destination=' + encodeURIComponent(lat + ',' + lng);
        const popupHtml = `
          <div style="font-family:system-ui,sans-serif;min-width:180px;">
            <strong style="font-size:13px;color:#111827;">${c.fantasia || c.nome}</strong><br/>
            <span style="font-size:11px;color:#6b7280;">${c.cidade || ''}</span>
            <div style="display:flex;gap:6px;margin-top:8px;">
             <button type="button" onclick="window.gcTracarRotaVisitaCRM(${c.idcliente})" style="flex:1;background:#1e3a8a;color:#fff;border:0;border-radius:6px;padding:6px;font-size:11px;font-weight:bold;cursor:pointer;">🧭 Rota</button>
              <button type="button" onclick="window.gcAbrirModalCRM('negocio', ${c.idcliente})" style="flex:1;background:#15803d;color:#fff;border:0;border-radius:6px;padding:6px;font-size:11px;font-weight:bold;cursor:pointer;">+ Proposta</button>
            </div>
          </div>`;
        L.marker([lat, lng]).addTo(map).bindPopup(popupHtml);
      });

     if (bounds.length > 0) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
      const irParaMinhaPosicao = () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition((pos) => {
          const eu = [pos.coords.latitude, pos.coords.longitude];
          L.circleMarker(eu, { radius: 8, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }).addTo(map).bindPopup('Você está aqui');
          map.setView(eu, 15);
        });
      };
      document.getElementById('gc-btn-minha-pos').onclick = irParaMinhaPosicao;
      irParaMinhaPosicao();
    };

    if (window.L) {
      inicializarLeaflet();
    } else {
      const cdnBase = 'https://unpkg.com' + '/leaflet@1.9.4/dist/';
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = cdnBase + 'leaflet.css';
      document.head.appendChild(css);

      const script = document.createElement('script');
      script.src = cdnBase + 'leaflet.js';
      script.onload = inicializarLeaflet;
      document.head.appendChild(script);
    }
  };
  window.gcNavegarCRM = (aba) => { abaAtiva = aba; renderizarCRM(); };
window.gcMudarAbaTarefas = (aba) => { abaTarefasAtiva = aba; renderizarCRM(); };
window.gcMudarEtapaFunil = (et) => { etapaFunilAtiva = et; renderizarCRM(); };
window.gcFiltrarClientes = (txt) => {
  buscaContato = txt;
  renderizarCRM();
  const inp = document.querySelector('input[oninput*="gcFiltrarClientes"]');
  if (inp) {
    inp.focus();
    const len = inp.value.length;
    inp.setSelectionRange(len, len);
  }
};
  window.gcConcluirTarefa = async (idtarefa, idcliente) => {
    const acao = prompt('Qual foi a ação tomada / resultado deste contato?');
    if (acao === null) return;
    let gpsStr = '';
    try {
      const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 6000 }));
      gpsStr = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
      const cli = dadosCRM.clientes.find((c) => String(c.idcliente) === String(idcliente));
      if (cli && !cli.rota_mapa) await apiPatch('tbcliente', `idcliente=eq.${idcliente}`, { rota_mapa: gpsStr });
    } catch (e) {}

    const tar = dadosCRM.tarefas.find((t) => t.idtarefa === idtarefa);
    const obsAtual = (tar && tar.descricao) ? tar.descricao + ' | ' : '';
    const novaDescricao = obsAtual + 'Ação: ' + (acao.trim() || 'Concluída sem observação');

    await apiPatch('tbcrm_tarefa', `idtarefa=eq.${idtarefa}`, {
      concluida: true,
      data_conclusao: new Date().toISOString(),
      gps_checkin: gpsStr,
      descricao: novaDescricao
    });

    await apiPost('tbcrm_historico', {
      idcliente,
      idvendedor: vendedorAtual.idtecnico,
      tipo: 'VISITA',
      comentario: 'Tarefa finalizada: ' + (acao.trim() || 'Sem observação') + (gpsStr ? ` (GPS: ${gpsStr})` : '')
    });

    await carregarDadosCRM();
    window.gcAbrirStatusContatoCRM(idcliente, '✓ Tarefa concluída! Escolha o próximo passo:');
  };

  let fotosVistoriaTemp = [];
  let horaInicioVistoriaAuto = null;

  window.gcAbrirVistoriaPropostaCRM = (idnegocio, idcliente) => {
    const area = document.getElementById('gc-crm-modal-area');
    if (!area) return;

    horaInicioVistoriaAuto = new Date().toISOString();
    fotosVistoriaTemp = [];

    const neg = dadosCRM.negocios.find((n) => String(n.idnegocio) === String(idnegocio));
    const cli = dadosCRM.clientes.find((c) => String(c.idcliente) === String(idcliente));
    const nomeCli = cli ? (cli.fantasia || cli.nome) : 'Cliente';
    const horaFmt = new Date(horaInicioVistoriaAuto).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    let pack = {};
    if (neg && neg.servicos_interesse) {
      try { pack = JSON.parse(neg.servicos_interesse); } catch (e) { pack = { obs: neg.servicos_interesse }; }
    }
    const valTotal = neg ? Number(neg.valor_estimado || 0) : 0;
    const valDesc = Number(pack.desconto || 0);
    const valSub = valTotal + valDesc;
    const temDadosTec = Boolean(pack.pragas || pack.area_int || pack.area_ext || pack.porta_iscas || pack.detalhes);
    const assAnterior = (neg && neg.assinatura_base64) || '';
    const idOsSgaeAtual = (neg && neg.idos_sgae) || pack.idos_sgae || '';
    const elOverlay = document.createElement('div');
    elOverlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;overflow-y:auto;';
    elOverlay.onclick = (e) => { if (e.target === elOverlay) window.gcFecharModalCRM(); };

    const box = document.createElement('div');
    box.style.cssText = 'background:#fff;border-radius:14px;padding:16px;width:100%;max-width:440px;max-height:92vh;overflow-y:auto;';
    box.innerHTML = [
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">',
        '<strong style="font-size:15px;color:#111827;">Atendimento Técnico / Proposta</strong>',
        '<span style="font-size:11px;background:#dbeafe;color:#1e40af;padding:3px 8px;border-radius:999px;font-weight:bold;">⏱️ Início: ' + horaFmt + '</span>',
      '</div>',
      '<div style="font-size:12px;color:#4b5563;margin-bottom:10px;">Cliente: <strong>' + nomeCli + '</strong></div>',
      '<input id="crm-neg-idos-sgae" type="hidden" value="' + idOsSgaeAtual + '">',
(idOsSgaeAtual ? '<div style="font-size:11px;background:#fef3c7;color:#92400e;padding:4px 8px;border-radius:6px;font-weight:bold;margin-bottom:8px;">🔗 Vinculado à OS SGAE #' + idOsSgaeAtual + '</div>' : ''),
      '<div style="font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">1. Tipo de Documento Gold Control:</div>',
      '<select id="crm-vp-tipo" style="width:100%;padding:9px;border:1px solid #d1d5db;border-radius:8px;margin-bottom:10px;font-size:14px;font-weight:bold;">',
        '<option value="PROPOSTA"' + (neg && neg.tipo_documento !== 'VISTORIA' ? ' selected' : '') + '>📄 Proposta Comercial / Orçamento</option>',
        '<option value="VISTORIA"' + (neg && neg.tipo_documento === 'VISTORIA' ? ' selected' : '') + '>📋 Vistoria Técnica de Campo</option>',
      '</select>',
      '<div style="font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">2. Serviços / Escopo (Gold Control):</div>',
      '<div id="crm-neg-lista-servicos" style="margin-bottom:6px;"></div>',
      '<button type="button" onclick="window.gcAdicionarLinhaServicoCRM()" style="width:100%;padding:7px;margin-bottom:8px;border:1px dashed #15803d;background:#f0fdf4;color:#15803d;border-radius:8px;font-size:12px;font-weight:bold;">+ Adicionar Serviço Gold Control</button>',
      '<input id="crm-neg-tit" value="' + ((neg && neg.titulo) || '').replace(/"/g, '&quot;') + '" placeholder="Resumo dos serviços *" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-bottom:8px;background:#f9fafb;font-size:12px;">',
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;background:#f3f4f6;padding:8px;border-radius:8px;margin-bottom:10px;text-align:center;">',
        '<div><div style="font-size:10px;font-weight:bold;color:#4b5563;">Sub Total</div><input id="crm-neg-subtotal" type="number" step="0.01" value="' + valSub.toFixed(2) + '" readonly style="width:100%;box-sizing:border-box;padding:5px;border:1px solid #d1d5db;border-radius:6px;background:#e5e7eb;color:#15803d;font-weight:bold;text-align:right;font-size:12px;"></div>',
        '<div><div style="font-size:10px;font-weight:bold;color:#4b5563;">Desconto</div><input id="crm-neg-desconto" type="number" step="0.01" value="' + valDesc.toFixed(2) + '" oninput="window.gcRecalcularTotalPropostaCRM()" style="width:100%;box-sizing:border-box;padding:5px;border:1px solid #fca5a5;border-radius:6px;background:#fff;color:#dc2626;font-weight:bold;text-align:right;font-size:12px;"></div>',
        '<div><div style="font-size:10px;font-weight:bold;color:#1e3a8a;">Total</div><input id="crm-neg-val" type="number" step="0.01" value="' + valTotal.toFixed(2) + '" readonly style="width:100%;box-sizing:border-box;padding:5px;border:1px solid #93c5fd;border-radius:6px;background:#eff6ff;color:#1e3a8a;font-weight:bold;text-align:right;font-size:12px;"></div>',
      '</div>',
      '<div id="crm-campos-tecnicos-box" style="display:' + (temDadosTec ? 'block' : 'none') + ';background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:10px;margin-bottom:10px;">',
        '<div id="crm-campos-tecnicos-titulo" style="font-size:12px;font-weight:bold;color:#1e3a8a;margin-bottom:6px;">📋 Dados Técnicos / Serviços</div>',
        '<div id="crm-tec-pragas-wrap" style="display:' + ((pack.pragas || pack.area_int || pack.area_ext) ? 'block' : 'none') + ';">',
          '<input id="crm-tec-pragas" value="' + (pack.pragas || '').replace(/"/g, '&quot;') + '" placeholder="Pragas encontradas ou verificadas" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #d1d5db;border-radius:8px;font-size:12px;margin-bottom:6px;">',
          '<input id="crm-tec-areaint" value="' + (pack.area_int || '').replace(/"/g, '&quot;') + '" placeholder="Descrição Área Interna" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #d1d5db;border-radius:8px;font-size:12px;margin-bottom:6px;">',
          '<input id="crm-tec-areaext" value="' + (pack.area_ext || '').replace(/"/g, '&quot;') + '" placeholder="Descrição Área Externa" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #d1d5db;border-radius:8px;font-size:12px;margin-bottom:6px;">',
        '</div>',
        '<div id="crm-tec-portaiscas-wrap" style="display:' + (pack.porta_iscas ? 'block' : 'none') + ';">',
          '<textarea id="crm-tec-portaiscas" rows="2" placeholder="Relação de Portas iscas e armadilhas (quantidades, locais...)" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #f59e0b;background:#fffbeb;border-radius:8px;font-size:12px;margin-bottom:6px;resize:vertical;">' + (pack.porta_iscas || '') + '</textarea>',
        '</div>',
        '<textarea id="crm-tec-detalhes-serv" rows="2" placeholder="Detalhes técnicos / Levantamento do serviço selecionado..." style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #93c5fd;background:#eff6ff;border-radius:8px;font-size:12px;margin-bottom:0;resize:vertical;">' + (pack.detalhes || '') + '</textarea>',
      '</div>',
      '<textarea id="crm-neg-obs" rows="2" placeholder="Observação" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #d1d5db;border-radius:8px;font-size:12px;margin-bottom:10px;resize:vertical;">' + (pack.obs || '') + '</textarea>',
      '<div style="font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">3. Fotos da Vistoria (Opcional):</div>',
      '<div style="display:flex;gap:8px;margin-bottom:6px;">',
        '<button type="button" onclick="document.getElementById(\'crm-inp-cam\').click()" style="flex:1;background:#f3f4f6;border:1px solid #d1d5db;border-radius:8px;padding:8px;font-size:12px;font-weight:bold;">📷 Câmera</button>',
        '<button type="button" onclick="document.getElementById(\'crm-inp-gal\').click()" style="flex:1;background:#f3f4f6;border:1px solid #d1d5db;border-radius:8px;padding:8px;font-size:12px;font-weight:bold;">🖼️ Galeria</button>',
        '<input id="crm-inp-cam" type="file" accept="image/*" capture="environment" onchange="window.gcAnexarFotoVistoriaCRM(this)" style="display:none;">',
        '<input id="crm-inp-gal" type="file" accept="image/*" multiple onchange="window.gcAnexarFotoVistoriaCRM(this)" style="display:none;">',
      '</div>',
      '<div id="crm-vp-fotos-preview" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;"></div>',
      '<div style="font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">4. Aprovação mediante Assinatura:</div>',
      '<input id="crm-vp-assinante" value="' + ((neg && neg.nome_assinante) || '').replace(/"/g, '&quot;') + '" placeholder="Nome completo de quem está assinando *" style="width:100%;box-sizing:border-box;padding:9px;border:1px solid #d1d5db;border-radius:8px;margin-bottom:8px;font-size:13px;">',
      '<button type="button" onclick="window.gcAbrirTelaCheiaAssinaturaCRM()" style="width:100%;padding:11px;border-radius:8px;border:1px dashed #1e3a8a;background:#eff6ff;color:#1e3a8a;font-weight:bold;font-size:13px;margin-bottom:8px;">✍️ Assinar na Tela (Tela Cheia Deitada)</button>',
      '<div id="crm-vp-assinatura-preview-box" style="display:' + (assAnterior ? 'block' : 'none') + ';border:1px solid #cbd5e1;border-radius:8px;background:#fff;padding:6px;text-align:center;margin-bottom:8px;">',
        '<img id="crm-vp-assinatura-img" src="' + assAnterior + '" style="width:100% !important;height:auto !important;max-height:180px !important;object-fit:contain;display:block;margin:0 auto;">',
        '<button type="button" onclick="window.gcLimparAssinaturaCRM()" style="margin-top:4px;background:#fee2e2;color:#991b1b;border:0;border-radius:6px;padding:4px 10px;font-size:11px;font-weight:bold;">Refazer Assinatura</button>',
      '</div>',
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;">',
        '<button type="button" onclick="window.gcFecharModalCRM()" style="padding:10px 14px;border-radius:8px;border:0;background:#e5e7eb;font-weight:bold;">Cancelar</button>',
              '<button type="button" onclick="window.gcSalvarVistoriaPropostaCRM(' + (idnegocio || 0) + ', ' + idcliente + ')" style="flex:1;padding:10px 14px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;">Concluir e Enviar Gold Control</button>',
      '</div>'
    ].join('');

    elOverlay.appendChild(box);
    area.innerHTML = '';
    area.appendChild(elOverlay);
    window.gcAdicionarLinhaServicoCRM();
    if (neg) {
      if (neg.titulo) document.getElementById('crm-neg-tit').value = neg.titulo;
      if (document.getElementById('crm-neg-desconto')) document.getElementById('crm-neg-desconto').value = valDesc.toFixed(2);
      if (document.getElementById('crm-neg-subtotal')) document.getElementById('crm-neg-subtotal').value = valSub.toFixed(2);
      if (document.getElementById('crm-neg-val')) document.getElementById('crm-neg-val').value = valTotal.toFixed(2);
    }
    window.gcIniciarCanvasAssinaturaCRM();
  };

  window.gcRenderFotosVistoriaCRM = () => {
    const prev = document.getElementById('crm-vp-fotos-preview');
    if (!prev) return;
    const svgLapis = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
    const svgLixeira = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
    prev.innerHTML = fotosVistoriaTemp.map((item, idx) => {
      const src = typeof item === 'string' ? item : item.dataUrl;
      const tipoTxt = (typeof item === 'object' && item.tipo) ? item.tipo.split(' - ')[1] || item.tipo : '';
      return `
        <div style="position:relative;width:86px;height:86px;border-radius:10px;overflow:hidden;border:1px solid #cbd5e1;background:#f8fafc;">
          <img src="${src}" style="width:100%;height:100%;object-fit:cover;display:block;">
          ${tipoTxt ? `<div style="position:absolute;bottom:0;left:0;right:0;background:rgba(15,23,42,.75);color:#fff;font-size:9px;padding:2px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${tipoTxt}</div>` : ''}
          <button type="button" onclick="window.gcEditarDadosFotoCRM(${idx})" title="Editar dados da foto" style="position:absolute;top:4px;left:4px;width:26px;height:26px;border-radius:7px;border:1px solid #bfdbfe;background:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.28);padding:0;">${svgLapis}</button>
          <button type="button" onclick="window.gcExcluirFotoVistoriaCRM(${idx})" title="Excluir foto" style="position:absolute;top:4px;right:4px;width:26px;height:26px;border-radius:7px;border:1px solid #fecaca;background:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.28);padding:0;">${svgLixeira}</button>
        </div>`;
    }).join('');
  };

  window.gcExcluirFotoVistoriaCRM = (idx) => {
    if (!confirm('Deseja excluir esta foto?')) return;
    fotosVistoriaTemp.splice(idx, 1);
    window.gcRenderFotosVistoriaCRM();
  };

  window.gcEditarDadosFotoCRM = (idx) => {
    const raw = fotosVistoriaTemp[idx];
    if (!raw) return;
    const foto = typeof raw === 'string'
      ? { dataUrl: raw, tipo: '', par: String(idx + 1), momento: '', obs: '', nao_conformidade: '', correcoes: '', local: '' }
      : raw;
    fotosVistoriaTemp[idx] = foto;

    const old = document.getElementById('gc-foto-editor-modal');
    if (old) old.remove();

    const tipos = [
      '0 - Não conformidade',
      '1 - Dedetização',
      '2 - Caixa d\'água',
      '3 - Bebedouro',
      '4 - Ar condicionado',
      '5 - Outros',
      '6 - Motor',
      '7 - Desentupimento',
      '8 - Limpeza',
      '9 - Serviços gerais'
    ];

    const isNC = String(foto.tipo || '').startsWith('0 -');
    const wrap = document.createElement('div');
    wrap.id = 'gc-foto-editor-modal';
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:99999;display:flex;align-items:center;justify-content:center;padding:12px;';
    wrap.innerHTML = `
      <div style="background:#fff;border-radius:16px;padding:16px;width:100%;max-width:420px;max-height:88vh;overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <div>
            <div style="font-size:11px;font-weight:bold;color:#15803d;">FOTO ${idx + 1}</div>
            <strong style="font-size:17px;color:#111827;">Editar dados da foto</strong>
          </div>
          <button type="button" onclick="document.getElementById('gc-foto-editor-modal').remove()" style="background:none;border:0;font-size:20px;color:#6b7280;padding:4px 8px;">✕</button>
        </div>
        <img src="${foto.dataUrl}" style="width:100%;height:150px;object-fit:cover;border-radius:12px;margin-bottom:10px;border:1px solid #e5e7eb;">
        <label style="display:block;font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">Tipo da foto</label>
        <select id="gc-fe-tipo" onchange="window.gcAlternarCamposFotoCRM()" style="width:100%;padding:10px;border:1px solid #15803d;border-radius:10px;font-size:13px;background:#fff;margin-bottom:10px;">
          <option value="">Selecione o tipo da foto</option>
          ${tipos.map((t) => `<option value="${t}" ${foto.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>

        <div id="gc-fe-par-wrap" style="display:${isNC ? 'none' : 'flex'};gap:10px;align-items:center;margin-bottom:10px;">
          <div style="flex:1;">
            <label style="display:block;font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">Par</label>
            <input id="gc-fe-par" type="number" min="1" value="${foto.par || (idx + 1)}" style="width:100%;box-sizing:border-box;padding:9px;border:1px solid #d1d5db;border-radius:10px;font-size:13px;">
          </div>
          <div style="flex:1.4;">
            <label style="display:block;font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">Momento da foto</label>
            <select id="gc-fe-momento" style="width:100%;padding:10px;border:1px solid #15803d;border-radius:10px;font-size:13px;background:#fff;">
              <option value="">Selecione</option>
              <option value="Antes" ${foto.momento === 'Antes' ? 'selected' : ''}>Antes</option>
              <option value="Durante" ${foto.momento === 'Durante' ? 'selected' : ''}>Durante</option>
              <option value="Depois" ${foto.momento === 'Depois' ? 'selected' : ''}>Depois</option>
            </select>
          </div>
        </div>

        <label style="display:block;font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">Observação</label>
        <textarea id="gc-fe-obs" rows="3" placeholder="Observação da foto" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #d1d5db;border-radius:10px;font-size:13px;margin-bottom:10px;resize:vertical;">${foto.obs || ''}</textarea>

        <div id="gc-fe-nc-wrap" style="display:${isNC ? 'block' : 'none'};">
          <label style="display:block;font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">Não conformidade</label>
          <input id="gc-fe-nc" value="${foto.nao_conformidade || ''}" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #d1d5db;border-radius:10px;font-size:13px;margin-bottom:10px;">
          <label style="display:block;font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">Correções</label>
          <input id="gc-fe-corr" value="${foto.correcoes || ''}" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #d1d5db;border-radius:10px;font-size:13px;margin-bottom:10px;">
          <label style="display:block;font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">Local</label>
          <input id="gc-fe-local" value="${foto.local || ''}" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #d1d5db;border-radius:10px;font-size:13px;margin-bottom:10px;">
        </div>

        <div style="display:flex;gap:10px;margin-top:6px;">
          <button type="button" onclick="document.getElementById('gc-foto-editor-modal').remove()" style="flex:1;padding:11px;border-radius:10px;border:1px solid #d1d5db;background:#fff;font-weight:bold;font-size:14px;">Fechar</button>
          <button type="button" onclick="window.gcSalvarDadosFotoCRM(${idx})" style="flex:1;padding:11px;border-radius:10px;border:0;background:#15803d;color:#fff;font-weight:bold;font-size:14px;">Salvar</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
  };

  window.gcAlternarCamposFotoCRM = () => {
    const tipo = (document.getElementById('gc-fe-tipo') || {}).value || '';
    const isNC = tipo.startsWith('0 -');
    const parWrap = document.getElementById('gc-fe-par-wrap');
    const ncWrap = document.getElementById('gc-fe-nc-wrap');
    if (parWrap) parWrap.style.display = isNC ? 'none' : 'flex';
    if (ncWrap) ncWrap.style.display = isNC ? 'block' : 'none';
  };

  window.gcSalvarDadosFotoCRM = (idx) => {
    const foto = fotosVistoriaTemp[idx];
    if (!foto) return;
    foto.tipo = (document.getElementById('gc-fe-tipo') || {}).value || '';
    foto.par = (document.getElementById('gc-fe-par') || {}).value || '';
    foto.momento = (document.getElementById('gc-fe-momento') || {}).value || '';
    foto.obs = (document.getElementById('gc-fe-obs') || {}).value.trim();
    foto.nao_conformidade = (document.getElementById('gc-fe-nc') || {}).value.trim();
    foto.correcoes = (document.getElementById('gc-fe-corr') || {}).value.trim();
    foto.local = (document.getElementById('gc-fe-local') || {}).value.trim();
    const modal = document.getElementById('gc-foto-editor-modal');
    if (modal) modal.remove();
    window.gcRenderFotosVistoriaCRM();
  };

  window.gcAnexarFotoVistoriaCRM = (inp) => {
    const files = Array.from(inp.files || []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          const max = 900;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          c.width = img.width * scale;
          c.height = img.height * scale;
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL('image/jpeg', 0.75);
          fotosVistoriaTemp.push({
            dataUrl,
            tipo: '',
                        par: String(fotosVistoriaTemp.length + 1),
            momento: '',
            obs: '',
            nao_conformidade: '',
            correcoes: '',
            local: ''
          });
          window.gcRenderFotosVistoriaCRM();
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  };
  let assinaturaDesenhada = false;
  let assinaturaBase64Temp = '';

  window.gcIniciarCanvasAssinaturaCRM = () => {
    assinaturaDesenhada = false;
    assinaturaBase64Temp = '';
  };

  window.gcLimparAssinaturaCRM = () => {
    assinaturaDesenhada = false;
    assinaturaBase64Temp = '';
    const prev = document.getElementById('crm-vp-assinatura-preview-box');
    if (prev) prev.style.display = 'none';
  };

  window.gcAbrirTelaCheiaAssinaturaCRM = () => {
    const old = document.getElementById('gc-assinatura-fullscreen');
    if (old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'gc-assinatura-fullscreen';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;display:flex;flex-direction:column;';
    wrap.innerHTML =
      '<div style="background:#1e3a8a;color:#fff;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;">' +
        '<strong style="font-size:14px;">✍️ Assine na área branca abaixo (vire o aparelho na horizontal)</strong>' +
        '<button type="button" onclick="document.getElementById(\'gc-assinatura-fullscreen\').remove()" style="background:#dc2626;color:#fff;border:0;border-radius:6px;padding:6px 10px;font-size:12px;font-weight:bold;">Cancelar</button>' +
      '</div>' +
      '<div style="flex:1;position:relative;background:#fafafa;margin:10px;border:2px dashed #94a3b8;border-radius:12px;overflow:hidden;">' +
        '<canvas id="crm-fs-canvas" style="width:100%;height:100%;touch-action:none;display:block;"></canvas>' +
        '<div style="position:absolute;bottom:14px;left:10%;right:10%;border-bottom:1px solid #cbd5e1;text-align:center;font-size:11px;color:#94a3b8;pointer-events:none;">Assinatura do Cliente / Responsável</div>' +
      '</div>' +
      '<div style="padding:10px 14px;display:flex;gap:10px;background:#f1f5f9;">' +
        '<button type="button" id="crm-fs-limpar" style="flex:1;padding:12px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;font-weight:bold;font-size:13px;">Limpar</button>' +
        '<button type="button" id="crm-fs-confirmar" style="flex:2;padding:12px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;font-size:14px;">✓ Confirmar Assinatura</button>' +
      '</div>';
    document.body.appendChild(wrap);

      const canvas = document.getElementById('crm-fs-canvas');
    const ctx = canvas.getContext('2d');
    let desenhou = false;
    let desenhando = false;

    const ajustarTamanhoCanvas = () => {
      const w = canvas.offsetWidth || window.innerWidth;
      const h = canvas.offsetHeight || (window.innerHeight - 120);
      if (canvas.width === w && canvas.height === h) return;
      let backup = null;
      if (desenhou && canvas.width > 0 && canvas.height > 0) {
        backup = document.createElement('canvas');
        backup.width = canvas.width;
        backup.height = canvas.height;
        backup.getContext('2d').drawImage(canvas, 0, 0);
      }
      canvas.width = w;
      canvas.height = h;
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      if (backup) ctx.drawImage(backup, 0, 0);
    };
    ajustarTamanhoCanvas();
    window.addEventListener('resize', ajustarTamanhoCanvas);
    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return { x: (t.clientX - r.left) * (canvas.width / r.width), y: (t.clientY - r.top) * (canvas.height / r.height) };
    };
    const start = (e) => { desenhando = true; desenhou = true; const p = getPos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
    const move = (e) => { if (!desenhando) return; e.preventDefault(); const p = getPos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); };
    const end = () => { desenhando = false; };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);

    document.getElementById('crm-fs-limpar').onclick = () => {
      desenhou = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    document.getElementById('crm-fs-confirmar').onclick = () => {
      if (!desenhou) return alert('Por favor, faça a assinatura na tela antes de confirmar.');
      assinaturaBase64Temp = canvas.toDataURL('image/png');
      assinaturaDesenhada = true;
      const prevBox = document.getElementById('crm-vp-assinatura-preview-box');
      const prevImg = document.getElementById('crm-vp-assinatura-img');
      if (prevImg) prevImg.src = assinaturaBase64Temp;
      if (prevBox) prevBox.style.display = 'block';
      wrap.remove();
    };
  };

  window.gcSalvarVistoriaPropostaCRM = async (idnegocio, idcliente) => {
    const tipoDoc = document.getElementById('crm-vp-tipo').value;
    const titulo = document.getElementById('crm-neg-tit').value.trim() || (tipoDoc === 'VISTORIA' ? 'Vistoria Técnica' : 'Proposta Comercial');
    const valor = parseFloat(document.getElementById('crm-neg-val').value) || 0;
    const assinante = document.getElementById('crm-vp-assinante').value.trim();
    const packTecnico = window.gcMontarPackTecnicoCRM();

    if (!assinante) return alert('Informe o nome completo de quem está assinando.');
    if (!assinaturaDesenhada || !assinaturaBase64Temp) return alert('Por favor, clique em "Assinar na Tela" e confirme a assinatura antes de finalizar.');

    const horaFimAuto = new Date().toISOString();
    const assinaturaBase64 = assinaturaBase64Temp;
    const payload = {
      tipo_documento: tipoDoc,
      titulo,
      valor_estimado: valor,
      servicos_interesse: packTecnico,
      etapa: 'PROPOSTA',
      hora_inicio: horaInicioVistoriaAuto,
      hora_fim: horaFimAuto,
      nome_assinante: assinante,
      assinatura_base64: assinaturaBase64,
      fotos_vistoria: fotosVistoriaTemp
    };
    let idAlvo = idnegocio;
    if (idAlvo) {
      await apiPatch('tbcrm_negocio', `idnegocio=eq.${idAlvo}`, payload);
    } else {
      const criado = await apiPost('tbcrm_negocio', Object.assign({
        idempresa: vendedorAtual.idempresa || 1,
        idcliente,
        idvendedor: vendedorAtual.idtecnico
      }, payload));
      idAlvo = Array.isArray(criado) && criado[0] ? criado[0].idnegocio : null;
    }

    await apiPost('tbcrm_historico', {
      idcliente,
      idnegocio: idAlvo,
      idvendedor: vendedorAtual.idtecnico,
      tipo: tipoDoc,
      comentario: `${tipoDoc === 'VISTORIA' ? 'Vistoria Técnica' : 'Proposta'} assinada por ${assinante} (${moeda(valor)})`
    });

    window.gcFecharModalCRM();
    etapaFunilAtiva = 'PROPOSTA';
    abaAtiva = 'negocios';
    carregarDadosCRM();
  };

  window.gcAbrirArquivosNegocioCRM = async (idnegocio) => {
    const area = document.getElementById('gc-crm-modal-area');
    if (!area) return;
    const neg = dadosCRM.negocios.find((n) => String(n.idnegocio) === String(idnegocio));
    if (!neg) return;

    const elOverlay = document.createElement('div');
    elOverlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
    elOverlay.onclick = (e) => { if (e.target === elOverlay) window.gcFecharModalCRM(); };

    const box = document.createElement('div');
    box.style.cssText = 'background:#fff;border-radius:14px;padding:16px;width:100%;max-width:420px;max-height:88vh;overflow-y:auto;';

    const titEl = document.createElement('strong');
    titEl.style.cssText = 'font-size:16px;display:block;margin-bottom:4px;';
    titEl.textContent = '📁 Documentos & Arquivos';

    const subEl = document.createElement('div');
    subEl.style.cssText = 'font-size:12px;color:#6b7280;margin-bottom:12px;';
    subEl.textContent = neg.titulo || '';

    const listaEl = document.createElement('div');
    listaEl.style.cssText = 'font-size:13px;color:#4b5563;';
    listaEl.textContent = 'Buscando arquivos retornados do Gold Control...';

    const btnClose = document.createElement('button');
    btnClose.type = 'button';
    btnClose.textContent = 'Fechar';
    btnClose.style.cssText = 'width:100%;margin-top:12px;padding:10px;border-radius:8px;border:0;background:#e5e7eb;font-weight:bold;';
    btnClose.onclick = () => window.gcFecharModalCRM();

    box.append(titEl, subEl, listaEl, btnClose);
    elOverlay.appendChild(box);
    area.innerHTML = '';
    area.appendChild(elOverlay);

    const cli = dadosCRM.clientes.find((c) => String(c.idcliente) === String(neg.idcliente));
    let anexos = [];
    if (neg.idos_gerada) {
      anexos = await apiGet(`tbosanexo?idos=eq.${neg.idos_gerada}&order=idanexo.desc`);
    }
    if ((!Array.isArray(anexos) || !anexos.length)) {
      const ultimos = await apiGet('tbosanexo?order=idanexo.desc&limit=15');
      if (Array.isArray(ultimos)) {
        anexos = ultimos.filter((a) => String(a.nome_arquivo || '').includes(String(neg.idnegocio)) || String(a.idos) === String(neg.idos_gerada));
      }
    }

    listaEl.innerHTML = '';
    if (Array.isArray(anexos) && anexos.length) {
      anexos.forEach((a) => {
        const url = a.url_arquivo || a.arquivo_url || '';
        const nomeArq = (a.nome_arquivo || a.tipo_anexo || 'Documento_GoldControl.pdf').replace(/^https:\/\/Gold Control\.sync/i, '');
        const card = document.createElement('div');
        card.style.cssText = 'padding:10px;border:1px solid #e5e7eb;border-radius:10px;margin-bottom:8px;background:#fff;';

        const info = document.createElement('div');
        info.innerHTML = '<div style="font-weight:bold;color:#111827;font-size:13px;">📄 ' + nomeArq + '</div><div style="font-size:11px;color:#6b7280;margin-bottom:8px;">Retornado do Gold Control</div>';
        card.appendChild(info);

        if (url) {
          const botoes = document.createElement('div');
          botoes.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';

          const btnVer = document.createElement('button');
          btnVer.type = 'button';
          btnVer.textContent = '👁️ Abrir';
          btnVer.style.cssText = 'background:#f3f4f6;color:#111827;border:1px solid #d1d5db;padding:7px 10px;border-radius:8px;font-size:12px;font-weight:bold;';
          btnVer.onclick = () => window.gcAbrirArquivoDataUrlCRM(url, nomeArq);

          const btnWpp = document.createElement('button');
          btnWpp.type = 'button';
          btnWpp.textContent = '🟢 WhatsApp';
          btnWpp.style.cssText = 'flex:1;background:#16a34a;color:#fff;border:0;padding:7px 10px;border-radius:8px;font-size:12px;font-weight:bold;';
          btnWpp.onclick = () => window.gcCompartilharArquivoCRM('whatsapp', url, nomeArq, cli, neg);

          const btnMail = document.createElement('button');
          btnMail.type = 'button';
          btnMail.textContent = '✉️ E-mail';
          btnMail.style.cssText = 'flex:1;background:#2563eb;color:#fff;border:0;padding:7px 10px;border-radius:8px;font-size:12px;font-weight:bold;';
          btnMail.onclick = () => window.gcCompartilharArquivoCRM('email', url, nomeArq, cli, neg);

          botoes.append(btnVer, btnWpp, btnMail);
          card.appendChild(botoes);
        }
        listaEl.appendChild(card);
      });
    } else {

      const vazio = document.createElement('div');
      vazio.style.cssText = 'padding:12px;background:#f9fafb;border-radius:8px;font-size:12px;color:#6b7280;margin-bottom:8px;';
      vazio.textContent = 'Nenhum PDF retornado do Gold Control ainda (clique em Ganho ou aguarde a sincronização).';
      listaEl.appendChild(vazio);
    }

    if (neg.assinatura_base64) {
      const boxAss = document.createElement('div');
      boxAss.style.cssText = 'padding:10px;border:1px solid #bbf7d0;background:#f0fdf4;border-radius:10px;margin-top:8px;';
      const lbl = document.createElement('div');
      lbl.style.cssText = 'font-size:12px;font-weight:bold;color:#15803d;';
      lbl.textContent = '✍️ Assinatura Coletada (' + (neg.nome_assinante || 'Cliente') + ')';
      boxAss.appendChild(lbl);
      if (neg.hora_inicio) {
        const hrs = document.createElement('div');
        hrs.style.cssText = 'font-size:11px;color:#374151;';
        hrs.textContent = 'Início: ' + dataBR(neg.hora_inicio) + ' • Fim: ' + dataBR(neg.hora_fim);
        boxAss.appendChild(hrs);
      }
      const imgAss = document.createElement('img');
      imgAss.src = neg.assinatura_base64;
      imgAss.style.cssText = 'max-height:70px;background:#fff;border:1px solid #d1d5db;border-radius:6px;margin-top:6px;';
      boxAss.appendChild(imgAss);
      listaEl.appendChild(boxAss);
    }
  };
  window.gcAbrirArquivoDataUrlCRM = async (url, nomeArq) => {
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank');
    } catch (e) {
      window.open(url, '_blank');
    }
  };

  window.gcCompartilharArquivoCRM = async (canal, url, nomeArq, cli, neg) => {
    const nomeClienteTxt = cli ? (cli.fantasia || cli.nome) : 'Cliente';
    const texto = `Olá ${nomeClienteTxt}, segue o documento *${nomeArq}* referente ao atendimento *${neg.titulo}* - Grupo Gold Control.`;

    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      const file = new File([blob], nomeArq, { type: blob.type || 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: nomeArq, text: texto, files: [file] });
        return;
      }
    } catch (e) {}

    if (canal === 'whatsapp') {
      const fone = cli && cli.telefone ? String(cli.telefone).replace(/\D/g, '') : '';
      const ddi = fone && !fone.startsWith('55') ? '55' + fone : fone;
      const msg = encodeURIComponent(texto + (url.startsWith('http') ? `\nLink: ${url}` : ''));
      window.open(ddi ? 'https://wa.me/' + ddi + '?text=' + msg : 'https://wa.me?text=' + msg, '_blank');

    } else {
      const emailDst = cli && cli.email ? cli.email : '';
      const assunto = encodeURIComponent(`${nomeArq} - Grupo Gold Control`);
      const corpo = encodeURIComponent(texto + (url.startsWith('http') ? `\n\nAcesse o documento: ${url}` : '\n\n(Documento anexado pelo aplicativo Gold Control)'));
      window.location.href = `mailto:${emailDst}?subject=${assunto}&body=${corpo}`;
    }
  };

window.gcAprovarPropostaGoldControl = async (idnegocio) => {
  const neg = dadosCRM.negocios.find((n) => String(n.idnegocio) === String(idnegocio));
  if (!neg) return;

  let idOsSgae = '';
  try { idOsSgae = JSON.parse(neg.servicos_interesse || '{}').idos_sgae || ''; } catch (e) {}
  const tagSgae = idOsSgae ? ` [OS SGAE #${idOsSgae}]` : '';

  const novaOs = await apiPost('tbos', {
    idempresa: vendedorAtual.idempresa || 1,
    idcliente: neg.idcliente,
    idtecnico: vendedorAtual.idtecnico,
    idvendedor: vendedorAtual.idtecnico,
    tipo_registro: neg.tipo_documento || 'PROPOSTA',
    valor_total: neg.valor_estimado || 0,
    observacao_os: `[${neg.tipo_documento === 'VISTORIA' ? 'VISTORIA CRM' : 'PROPOSTA CRM'} #${neg.idnegocio}]${tagSgae} ${neg.titulo} - ${neg.servicos_interesse || ''}`,
    datahora_agendado: new Date().toISOString()
  });

  const idosGerada = Array.isArray(novaOs) && novaOs[0] ? novaOs[0].idos : null;
  await apiPatch('tbcrm_negocio', `idnegocio=eq.${idnegocio}`, {
    etapa: 'GANHO',
    idos_gerada: idosGerada,
    atualizado_em: new Date().toISOString()
  });

  await apiPost('tbcrm_historico', {
    idcliente: neg.idcliente,
    idnegocio,
    idvendedor: vendedorAtual.idtecnico,
    tipo: 'GANHO',
    comentario: `Proposta aprovada (${moeda(neg.valor_estimado)})${tagSgae} e enviada ao Gold Control.`
  });

  alert('Proposta aprovada e enviada ao Gold Control!');
  carregarDadosCRM();
};
  window.gcMarcarPerdido = async (idnegocio) => {
    const motivo = prompt('Motivo da perda (ex.: Preço, Concorrência, Sem retorno):') || 'Não informado';
   await apiPatch('tbcrm_negocio', `idnegocio=eq.${idnegocio}`, { etapa: 'PERDIDO' });
    carregarDadosCRM();
  };
  let ultimoCnpjConsultado = '';
  window.gcFecharModalCRM = () => {
    const area = document.getElementById('gc-crm-modal-area');
    if (area) area.innerHTML = '';
  };
   window.gcVerificarClienteExistente = async (docLimpo) => {
    if (!docLimpo || (docLimpo.length !== 11 && docLimpo.length !== 14)) return null;

    let achado = dadosCRM.clientes.find((c) => String(c.cpfcnpj || '').replace(/\D/g, '') === docLimpo);

    if (!achado) {
      const mascarado = docLimpo.length === 14
        ? docLimpo.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
        : docLimpo.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
      const res = await apiGet('tbcliente?or=(cpfcnpj.eq.' + docLimpo + ',cpfcnpj.eq.' + mascarado + ')&limit=1');
      if (Array.isArray(res) && res[0]) achado = res[0];
    }

    return achado || null;
  };

  window.gcAutoBuscarCNPJ = async (valor) => {
    const limpo = String(valor || '').replace(/\D/g, '');
    const statusEl = document.getElementById('crm-cnpj-status');

    if ((limpo.length === 11 || limpo.length === 14) && limpo !== ultimoCnpjConsultado) {
      ultimoCnpjConsultado = limpo;
      const existente = await window.gcVerificarClienteExistente(limpo);

      if (existente) {
        if (statusEl) {
          statusEl.style.display = 'block';
          statusEl.style.color = '#b45309';
          statusEl.innerHTML = '⚠️ <strong>Cliente já cadastrado:</strong> ' + (existente.fantasia || existente.nome) +
            ' <button type="button" onclick="window.gcAbrirModalCRM(\'negocio\', ' + existente.idcliente + ')" style="margin-left:6px;padding:3px 8px;border-radius:6px;border:0;background:#15803d;color:#fff;font-size:11px;font-weight:bold;">+ Criar Proposta</button>';
        }
        return;
      }

      if (limpo.length === 14) {
        window.gcConsultarCNPJManual();
      }
    }
  };
  window.gcObterIdClientePorTexto = (texto) => {
        const hid = document.getElementById('crm-neg-cli-id');
    if (hid && hid.value) return parseInt(hid.value, 10);
    const limpo = String(texto || '').trim().toLowerCase();
    if (!limpo) return null;
    const achado = dadosCRM.clientes.find((c) => {
      const rotulo = ((c.fantasia || c.nome) + (c.cpfcnpj ? ' - ' + c.cpfcnpj : '')).toLowerCase();
      return rotulo === limpo || (c.fantasia || '').toLowerCase() === limpo || (c.nome || '').toLowerCase() === limpo;
    });
    return achado ? parseInt(achado.idcliente, 10) : null;
  };


  window.gcConsultarCNPJManual = async () => {
    const docInput = document.getElementById('crm-cli-doc');
    const statusEl = document.getElementById('crm-cnpj-status');
    const cnpj = String((docInput && docInput.value) || '').replace(/\D/g, '');

    if (cnpj.length !== 14) {
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.color = '#dc2626';
        statusEl.textContent = 'Digite os 14 números do CNPJ para consultar.';
      }
      return;
    }

    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.color = '#1e3a8a';
      statusEl.textContent = 'Consultando Receita Federal...';
    }
          try {
      const apiPath = '/api/cnpj/v1/';
      const resp = await origFetch('https://brasilapi.com.br' + apiPath + cnpj);
      if (!resp.ok) throw new Error('CNPJ não encontrado.');
      const dados = await resp.json();
      document.getElementById('crm-cli-nome').value = dados.razao_social || '';
      document.getElementById('crm-cli-fantasia').value = dados.nome_fantasia || dados.razao_social || '';
      document.getElementById('crm-cli-resp').value = (dados.qsa && dados.qsa[0] && dados.qsa[0].nome_socio) || dados.nome_fantasia || '';
      document.getElementById('crm-cli-cep').value = dados.cep || '';
      document.getElementById('crm-cli-end').value = ((dados.descricao_tipo_de_logradouro || '') + ' ' + (dados.logradouro || '')).trim();
      document.getElementById('crm-cli-num').value = dados.numero || '';
      document.getElementById('crm-cli-comp').value = dados.complemento || '';
      document.getElementById('crm-cli-bairro').value = dados.bairro || '';
      document.getElementById('crm-cli-cid').value = dados.municipio || '';
      document.getElementById('crm-cli-tel').value = dados.ddd_telefone_1 || '';
      document.getElementById('crm-cli-cel').value = dados.ddd_telefone_2 || '';
      document.getElementById('crm-cli-email').value = dados.email || '';
      if (statusEl) {
        statusEl.style.color = '#15803d';
        statusEl.textContent = '✓ Dados preenchidos pela Receita Federal!';
      }
    } catch (e) {
      if (statusEl) {
        statusEl.style.color = '#dc2626';
        statusEl.textContent = 'CNPJ não encontrado ou erro na consulta.';
      }
    }
  };
  window.gcAdicionarLinhaServicoCRM = () => {
    const listaEl = document.getElementById('crm-neg-lista-servicos');
    if (!listaEl) return;

    const row = document.createElement('div');
    row.className = 'crm-serv-row';
    row.style.cssText = 'position:relative;display:flex;gap:6px;margin-bottom:6px;align-items:center;';
    row.innerHTML =
      '<div style="position:relative;flex:2;min-width:0;">' +
        '<input class="crm-serv-desc" onfocus="window.gcFiltrarListaServicoCRM(this)" oninput="window.gcFiltrarListaServicoCRM(this)" onblur="setTimeout(()=>{const d=this.nextElementSibling;if(d)d.style.display=\'none\';},220)" placeholder="Toque ou digite o serviço Gold Control..." autocomplete="off" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #d1d5db;border-radius:8px;font-size:12px;">' +
        '<div class="crm-serv-drop" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:99999;background:#fff;border:1px solid #15803d;border-radius:8px;max-height:170px;overflow-y:auto;box-shadow:0 6px 16px rgba(0,0,0,.22);"></div>' +
      '</div>' +
      '<input type="number" step="0.01" placeholder="R$ 0,00" oninput="window.gcRecalcularTotalPropostaCRM()" class="crm-serv-val" style="width:92px;padding:8px;border:1px solid #d1d5db;border-radius:8px;font-size:12px;text-align:right;">' +
      '<button type="button" onclick="this.parentElement.remove();window.gcRecalcularTotalPropostaCRM();" style="background:#fee2e2;color:#991b1b;border:0;border-radius:6px;padding:8px;font-weight:bold;font-size:12px;">✕</button>';
    listaEl.appendChild(row);
  };

  window.gcFiltrarListaServicoCRM = (inp) => {
    const drop = inp.nextElementSibling;
    if (!drop) return;
    const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const termo = norm(inp.value);
    const servs = (dadosCRM.servicos || []).filter((s) => !termo || norm(s.descricao).includes(termo));

    drop.innerHTML = servs.length
      ? servs.map((s) => {
          const val = Number(s.valor_sugerido || 0);
          const descEsc = s.descricao.replace(/'/g, "\\'").replace(/"/g, '&quot;');
          return `<div onmousedown="window.gcSelecionarServicoDropCRM(this, '${descEsc}', ${val})" style="padding:8px 10px;border-bottom:1px solid #f3f4f6;font-size:12px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;"><span>${s.descricao}</span><strong style="color:#15803d;margin-left:6px;">${val > 0 ? moeda(val) : ''}</strong></div>`;
        }).join('')
      : '<div style="padding:8px;font-size:11px;color:#6b7280;">Nenhum serviço encontrado</div>';

    drop.style.display = 'block';
    window.gcRecalcularTotalPropostaCRM();
  };

  window.gcSelecionarServicoDropCRM = (itemEl, desc, val) => {
    const wrap = itemEl.parentElement.parentElement;
    const inpDesc = wrap.querySelector('.crm-serv-desc');
    const inpVal = wrap.parentElement.querySelector('.crm-serv-val');
    if (inpDesc) inpDesc.value = desc;
    if (inpVal && val > 0) inpVal.value = Number(val).toFixed(2);
    itemEl.parentElement.style.display = 'none';
    window.gcRecalcularTotalPropostaCRM();
  };


  window.gcAoEscolherServicoCRM = (inpDesc) => {
    const texto = String(inpDesc.value || '').trim().toLowerCase();
    const serv = (dadosCRM.servicos || []).find((s) => s.descricao.trim().toLowerCase() === texto);
    const inpVal = inpDesc.parentElement.querySelector('.crm-serv-val');
    if (serv && inpVal && Number(serv.valor_sugerido) > 0) {
      inpVal.value = Number(serv.valor_sugerido).toFixed(2);
    }
    window.gcRecalcularTotalPropostaCRM();
  };

  window.gcRecalcularTotalPropostaCRM = () => {
    const rows = document.querySelectorAll('#crm-neg-lista-servicos .crm-serv-row');
    let subTotal = 0;
    const nomes = [];
    rows.forEach((r) => {
      const inpDesc = r.querySelector('.crm-serv-desc');
      const inpVal = r.querySelector('.crm-serv-val');
      const desc = inpDesc ? inpDesc.value.trim() : '';
      const val = inpVal ? (parseFloat(inpVal.value) || 0) : 0;
      if (desc) nomes.push(val > 0 ? `${desc} (${moeda(val)})` : desc);
      subTotal += val;
    });

    const descInput = document.getElementById('crm-neg-desconto');
    const desconto = descInput ? (parseFloat(descInput.value) || 0) : 0;
    const totalFinal = Math.max(0, subTotal - desconto);

    const subEl = document.getElementById('crm-neg-subtotal');
    const totalEl = document.getElementById('crm-neg-val');
    const titEl = document.getElementById('crm-neg-tit');

    if (subEl) subEl.value = subTotal.toFixed(2);
    if (totalEl) totalEl.value = totalFinal.toFixed(2);
    if (titEl) {
      let resumo = nomes.join(' + ');
      if (desconto > 0 && resumo) resumo += ` [Desc: -${moeda(desconto)}]`;
      titEl.value = resumo;
    }
  };
  window.gcAbrirModalCRM = (tipo, idclientePre = '', idnegocioEdit = null) => {
    const area = document.getElementById('gc-crm-modal-area');
    if (!area) return;

    const cliPre = dadosCRM.clientes.find((c) => String(c.idcliente) === String(idclientePre));
    const valorPre = cliPre ? (cliPre.fantasia || cliPre.nome) : '';
    const idPre = cliPre ? cliPre.idcliente : '';
    const datalistClientes =
      '<div style="position:relative;margin-bottom:8px;">' +
        '<input type="hidden" id="crm-neg-cli-id" value="' + idPre + '">' +
        '<input id="crm-neg-cli" value="' + valorPre.replace(/"/g, '&quot;') + '" onfocus="window.gcFiltrarDropClienteCRM(this)" oninput="window.gcFiltrarDropClienteCRM(this)" onblur="setTimeout(()=>{const d=document.getElementById(\'gc-drop-cli-crm\');if(d)d.style.display=\'none\';},220)" placeholder="Digite nome ou CNPJ do cliente..." autocomplete="off" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #d1d5db;border-radius:8px;font-size:14px;">' +
        '<div id="gc-drop-cli-crm" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:99999;background:#fff;border:1px solid #d1d5db;border-radius:10px;max-height:200px;overflow-y:auto;box-shadow:0 8px 20px rgba(0,0,0,.18);"></div>' +
      '</div>';
    window.gcFiltrarDropClienteCRM = (inp) => {
      const drop = document.getElementById('gc-drop-cli-crm');
      const hid = document.getElementById('crm-neg-cli-id');
      if (hid) hid.value = '';
      if (!drop) return;
      const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const termo = norm(inp.value);
      const lista = dadosCRM.clientes.filter((c) => !termo || norm((c.fantasia || '') + ' ' + (c.nome || '') + ' ' + (c.cpfcnpj || '')).includes(termo));
      drop.innerHTML = lista.length
        ? lista.slice(0, 60).map((c) => {
            const nm = (c.fantasia || c.nome || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
            return `<div onmousedown="window.gcSelecionarDropClienteCRM(${c.idcliente}, '${nm}')" style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid #f3f4f6;cursor:pointer;"><span style="color:#6b7280;font-size:16px;">🏢</span><span style="font-size:14px;color:#111827;">${c.fantasia || c.nome}</span></div>`;
          }).join('')
        : '<div style="padding:10px;font-size:12px;color:#9ca3af;">Nenhum cliente encontrado</div>';
      drop.style.display = 'block';
    };
    window.gcSelecionarDropClienteCRM = (id, nome) => {
      const inp = document.getElementById('crm-neg-cli');
      const hid = document.getElementById('crm-neg-cli-id');
      const drop = document.getElementById('gc-drop-cli-crm');
      if (inp) inp.value = nome;
      if (hid) hid.value = id;
      if (drop) drop.style.display = 'none';
    };
    const overlayStyle = 'position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:99996;display:flex;align-items:center;justify-content:center;padding:16px;';
    const boxStyle = 'background:#fff;border-radius:12px;padding:18px;width:100%;max-width:420px;max-height:90vh;overflow-y:auto;';
    const inpStyle = 'width:100%;box-sizing:border-box;padding:10px;margin-bottom:8px;border:1px solid #d1d5db;border-radius:8px;';
    const btnCancel = '<button type="button" onclick="window.gcFecharModalCRM()" style="padding:10px 14px;border-radius:8px;border:1px solid #d1d5db;background:#f3f4f6;">Cancelar</button>';

    if (tipo === 'rapido') {
      const itemBtn = 'padding:12px;border-radius:10px;border:1px solid #d1d5db;background:#f9fafb;text-align:left;font-weight:bold;';
      area.innerHTML =
        '<div onclick="if(event.target===this)window.gcFecharModalCRM()" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99995;display:flex;align-items:flex-end;">' +
          '<div style="background:#fff;width:100%;border-radius:16px 16px 0 0;padding:20px;display:flex;flex-direction:column;gap:10px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
              '<strong style="font-size:16px;">Ação Rápida</strong>' +
              '<button type="button" onclick="window.gcFecharModalCRM()" style="border:0;background:#f3f4f6;border-radius:50%;width:30px;height:30px;font-weight:bold;">✕</button>' +
            '</div>' +
            '<button type="button" onclick="window.gcAbrirModalCRM(\'cliente\')" style="' + itemBtn + '">🏢 Novo Cliente / Lead (Gold Control)</button>' +
            '<button type="button" onclick="window.gcAbrirModalCRM(\'negocio\')" style="' + itemBtn + '">💰 Nova Proposta / Negócio</button>' +
            '<button type="button" onclick="window.gcAbrirModalCRM(\'tarefa\')" style="' + itemBtn + '">📅 Agendar Visita / Tarefa</button>' +
            '<button type="button" onclick="window.gcAbrirModalCRM(\'nota\')" style="' + itemBtn + '">📝 Inserir Nota no Histórico</button>' +
          '</div>' +
        '</div>';
       } else if (tipo === 'cliente') {
      ultimoCnpjConsultado = '';
      area.innerHTML =
        '<div onclick="if(event.target===this)window.gcFecharModalCRM()" style="' + overlayStyle + '">' +
               '<div style="' + boxStyle + 'max-height:82vh;overflow-y:auto;">' +
        '<strong style="font-size:16px;display:block;margin-bottom:10px;">Novo Cliente / Lead (Gold Control)</strong>' +
        '<div style="display:flex;gap:6px;margin-bottom:6px;">' +
          '<input id="crm-cli-doc" oninput="window.gcAutoBuscarCNPJ(this.value)" placeholder="CPF / CNPJ (busca automática)" style="flex:1;box-sizing:border-box;padding:9px;border:1px solid #d1d5db;border-radius:8px;font-size:13px;">' +
          '<button type="button" onclick="window.gcConsultarCNPJManual()" style="padding:0 12px;border-radius:8px;border:0;background:#1e3a8a;color:#fff;font-weight:bold;font-size:12px;">Buscar</button>' +
        '</div>' +
        '<div id="crm-cnpj-status" style="display:none;font-size:11px;font-weight:bold;margin-bottom:8px;"></div>' +
        '<input id="crm-cli-nome" placeholder="Nome / Razão Social *" style="' + inpStyle + '">' +
        '<input id="crm-cli-fantasia" placeholder="Fantasia / Apelido" style="' + inpStyle + '">' +
        '<input id="crm-cli-resp" placeholder="Responsável" style="' + inpStyle + '">' +
        '<div style="display:flex;gap:6px;">' +
          '<input id="crm-cli-cep" onblur="window.gcBuscarCEPCrm(this.value)" placeholder="CEP" style="' + inpStyle + 'flex:1;">' +
          '<input id="crm-cli-cid" placeholder="Cidade (ex: Coromandel)" style="' + inpStyle + 'flex:2;">' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<input id="crm-cli-end" placeholder="Endereço (Rua / Av.)" style="' + inpStyle + 'flex:3;">' +
          '<input id="crm-cli-num" placeholder="Número" style="' + inpStyle + 'flex:1;">' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<input id="crm-cli-bairro" placeholder="Bairro" style="' + inpStyle + 'flex:1;">' +
          '<input id="crm-cli-comp" placeholder="Complemento" style="' + inpStyle + 'flex:1;">' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<input id="crm-cli-tel" placeholder="Telefone" style="' + inpStyle + 'flex:1;">' +
          '<input id="crm-cli-cel" placeholder="Celular / WhatsApp" style="' + inpStyle + 'flex:1;">' +
        '</div>' +
        '<input id="crm-cli-email" placeholder="E-mail" style="' + inpStyle + '">' +
        '<textarea id="crm-cli-obs" rows="2" placeholder="Observação" style="' + inpStyle + 'resize:vertical;margin-bottom:10px;"></textarea>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
          btnCancel +
          '<button type="button" onclick="window.gcSalvarClienteCRM()" style="padding:10px 16px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;">Salvar + GPS → Gold Control</button>' +
        '</div>' +
        '</div>' +
        '</div>';
    } else if (tipo === 'negocio') {
    let negEd = idnegocioEdit ? dadosCRM.negocios.find((x) => Number(x.idnegocio) === Number(idnegocioEdit)) : null;
if (!negEd && window._gcPrePropostaSGAE) {
  negEd = window._gcPrePropostaSGAE;
  window._gcPrePropostaSGAE = null;
}
      let packEd = {};
      if (negEd && negEd.servicos_interesse) {
        try { packEd = JSON.parse(negEd.servicos_interesse); } catch (e) { packEd = { obs: negEd.servicos_interesse }; }
      }
      const valAtual = negEd ? Number(negEd.valor_estimado || 0) : 0;
      const descAtual = Number(packEd.desconto || 0);
      const subAtual = valAtual + descAtual;
      const tipoDocAtual = (negEd && negEd.tipo_documento) || 'ORCAMENTO';

      area.innerHTML =
        '<div onclick="if(event.target===this)window.gcFecharModalCRM()" style="' + overlayStyle + '">' +
        '<div style="' + boxStyle + '">' +
          '<strong style="font-size:16px;display:block;margin-bottom:10px;">' + (negEd ? 'Evoluir Contato → Proposta' : 'Nova Proposta / Orçamento') + '</strong>' +
          '<input id="crm-neg-id-edit" type="hidden" value="' + (negEd ? negEd.idnegocio : '') + '">' +
        '<input id="crm-neg-idos-sgae" type="hidden" value="' + ((negEd && negEd.idos_sgae) || packEd.idos_sgae || '') + '">' +
          datalistClientes +
          '<select id="crm-neg-tipo-doc" style="' + inpStyle + 'font-weight:bold;color:#1e3a8a;background:#eff6ff;border-color:#bfdbfe;">' +
            '<option value="ORCAMENTO"' + (tipoDocAtual !== 'VISTORIA' ? ' selected' : '') + '>📄 Tipo: Orçamento / Proposta</option>' +
            '<option value="VISTORIA"' + (tipoDocAtual === 'VISTORIA' ? ' selected' : '') + '>📋 Tipo: Vistoria Técnica</option>' +
          '</select>' +
          '<div style="font-size:12px;font-weight:bold;color:#374151;margin:4px 0;">Serviços (Modo de Aplicação Gold Control):</div>' +
          '<div id="crm-neg-lista-servicos" style="margin-bottom:6px;"></div>' +
          '<button type="button" onclick="window.gcAdicionarLinhaServicoCRM()" style="width:100%;padding:7px;margin-bottom:8px;border:1px dashed #15803d;background:#f0fdf4;color:#15803d;border-radius:8px;font-size:12px;font-weight:bold;">+ Adicionar Modo Aplicação</button>' +
          '<input id="crm-neg-tit" value="' + ((negEd && negEd.titulo) || '').replace(/"/g, '&quot;') + '" placeholder="Resumo automático dos serviços *" style="' + inpStyle + 'background:#f9fafb;font-size:12px;">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;background:#f3f4f6;padding:8px;border-radius:8px;margin-bottom:10px;text-align:center;">' +
            '<div>' +
              '<div style="font-size:10px;font-weight:bold;color:#4b5563;margin-bottom:2px;">Vlr. Sub Total</div>' +
              '<input id="crm-neg-subtotal" type="number" step="0.01" value="' + subAtual.toFixed(2) + '" readonly style="width:100%;box-sizing:border-box;padding:6px 4px;border:1px solid #d1d5db;border-radius:6px;background:#e5e7eb;color:#15803d;font-weight:bold;text-align:right;font-size:12px;">' +
            '</div>' +
            '<div>' +
              '<div style="font-size:10px;font-weight:bold;color:#4b5563;margin-bottom:2px;">Vlr. Desconto</div>' +
              '<input id="crm-neg-desconto" type="number" step="0.01" value="' + descAtual.toFixed(2) + '" oninput="window.gcRecalcularTotalPropostaCRM()" style="width:100%;box-sizing:border-box;padding:6px 4px;border:1px solid #fca5a5;border-radius:6px;background:#fff;color:#dc2626;font-weight:bold;text-align:right;font-size:12px;">' +
            '</div>' +
            '<div>' +
              '<div style="font-size:10px;font-weight:bold;color:#1e3a8a;margin-bottom:2px;">Total Serviço</div>' +
              '<input id="crm-neg-val" type="number" step="0.01" value="' + valAtual.toFixed(2) + '" readonly style="width:100%;box-sizing:border-box;padding:6px 4px;border:1px solid #93c5fd;border-radius:6px;background:#eff6ff;color:#1e3a8a;font-weight:bold;text-align:right;font-size:12px;">' +
            '</div>' +
          '</div>' +
          '<select id="crm-neg-etapa" style="' + inpStyle + '">' +
            '<option value="CONTATO">Etapa: Contato</option>' +
            '<option value="PROPOSTA" selected>Etapa: Proposta</option>' +
          '</select>' +
          '<div id="crm-campos-tecnicos-box" style="display:' + ((packEd.pragas || packEd.area_int || packEd.area_ext || packEd.porta_iscas || packEd.detalhes) ? 'block' : 'none') + ';background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:10px;margin-bottom:8px;">' +
            '<div id="crm-campos-tecnicos-titulo" style="font-size:12px;font-weight:bold;color:#1e3a8a;margin-bottom:6px;">📋 Dados Técnicos / Serviços</div>' +
            '<div id="crm-tec-pragas-wrap" style="display:' + ((packEd.pragas || packEd.area_int || packEd.area_ext) ? 'block' : 'none') + ';">' +
              '<input id="crm-tec-pragas" value="' + (packEd.pragas || '').replace(/"/g, '&quot;') + '" placeholder="Pragas encontradas ou verificadas" style="' + inpStyle + 'margin-bottom:6px;">' +
              '<input id="crm-tec-areaint" value="' + (packEd.area_int || '').replace(/"/g, '&quot;') + '" placeholder="Descrição Área Interna" style="' + inpStyle + 'margin-bottom:6px;">' +
              '<input id="crm-tec-areaext" value="' + (packEd.area_ext || '').replace(/"/g, '&quot;') + '" placeholder="Descrição Área Externa" style="' + inpStyle + 'margin-bottom:6px;">' +
            '</div>' +
            '<div id="crm-tec-portaiscas-wrap" style="display:' + (packEd.porta_iscas ? 'block' : 'none') + ';">' +
              '<textarea id="crm-tec-portaiscas" rows="2" placeholder="Relação de Portas iscas e armadilhas (quantidades, locais...)" style="' + inpStyle + 'border-color:#f59e0b;background:#fffbeb;resize:vertical;margin-bottom:6px;">' + (packEd.porta_iscas || '') + '</textarea>' +
            '</div>' +
            '<textarea id="crm-tec-detalhes-serv" rows="3" placeholder="Detalhes técnicos / Levantamento do serviço selecionado..." style="' + inpStyle + 'border-color:#93c5fd;background:#eff6ff;resize:vertical;margin-bottom:0;">' + (packEd.detalhes || '') + '</textarea>' +
          '</div>' +
          '<textarea id="crm-neg-obs" rows="3" placeholder="Observação" style="' + inpStyle + 'resize:vertical;margin-bottom:10px;">' + (packEd.obs || '') + '</textarea>' +
          '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
            btnCancel +
            '<button type="button" onclick="window.gcSalvarNegocioCRM()" style="padding:10px 16px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;">Salvar Proposta</button>' +
          '</div>' +
        '</div>' +
      '</div>';
window.gcAdicionarLinhaServicoCRM();
if (negEd) {
  if (negEd.titulo) document.getElementById('crm-neg-tit').value = negEd.titulo;
  const primeiraDesc = document.querySelector('#crm-neg-lista-servicos .crm-serv-desc');
  const primeiroVal = document.querySelector('#crm-neg-lista-servicos .crm-serv-val');
  if (primeiraDesc && negEd.titulo) primeiraDesc.value = negEd.titulo;
  if (primeiroVal && valAtual > 0) primeiroVal.value = valAtual.toFixed(2);
  if (document.getElementById('crm-neg-desconto')) document.getElementById('crm-neg-desconto').value = descAtual.toFixed(2);
  if (document.getElementById('crm-neg-subtotal')) document.getElementById('crm-neg-subtotal').value = subAtual.toFixed(2);
  if (document.getElementById('crm-neg-val')) document.getElementById('crm-neg-val').value = valAtual.toFixed(2);
}
    } else if (tipo === 'tarefa') {
      area.innerHTML =
        '<div onclick="if(event.target===this)window.gcFecharModalCRM()" style="' + overlayStyle + '">' +
          '<div style="' + boxStyle + '">' +
            '<strong style="font-size:16px;display:block;margin-bottom:12px;">Agendar Visita / Tarefa</strong>' +
                        datalistClientes +
            '<input id="crm-tar-cli" list="gc-lista-clientes" value="' + valorPre.replace(/"/g, '&quot;') + '" placeholder="Digite nome ou CNPJ do cliente..." autocomplete="off" style="' + inpStyle + '">' +
            '<select id="crm-tar-tipo" style="' + inpStyle + '">' +
              '<option value="VISITA">Visita Presencial</option>' +
              '<option value="LIGACAO">Ligação / WhatsApp</option>' +
              '<option value="RETORNO">Retorno de Proposta</option>' +
            '</select>' +
            '<input id="crm-tar-data" type="datetime-local" style="' + inpStyle + '">' +
            '<input id="crm-tar-desc" placeholder="Observação da visita" style="' + inpStyle + 'margin-bottom:12px;">' +
            '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
              btnCancel +
              '<button type="button" onclick="window.gcSalvarTarefaCRM()" style="padding:10px 16px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;">Agendar</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    } else if (tipo === 'nota') {
      area.innerHTML =
        '<div onclick="if(event.target===this)window.gcFecharModalCRM()" style="' + overlayStyle + '">' +
          '<div style="' + boxStyle + '">' +
            '<strong style="font-size:16px;display:block;margin-bottom:12px;">Inserir Nota no Histórico</strong>' +
                    datalistClientes +
            '<textarea id="crm-not-txt" rows="3" placeholder="Escreva a observação..." style="' + inpStyle + 'margin-bottom:12px;"></textarea>' +
            '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
              btnCancel +
              '<button type="button" onclick="window.gcSalvarNotaCRM()" style="padding:10px 16px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;">Salvar Nota</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    }
  };

  window.gcSalvarClienteCRM = async () => {
    const nome = document.getElementById('crm-cli-nome').value.trim();
    if (!nome) return alert('Informe o Nome / Razão Social.');
    const fantasia = document.getElementById('crm-cli-fantasia').value.trim() || nome;
    const cpfcnpj = document.getElementById('crm-cli-doc').value.trim();
        const docLimpo = cpfcnpj.replace(/\D/g, '');
    if (docLimpo.length === 11 || docLimpo.length === 14) {
      const existente = await window.gcVerificarClienteExistente(docLimpo);
      if (existente) {
        alert('Este CPF/CNPJ já está cadastrado no Gold Control para: ' + (existente.fantasia || existente.nome));
        return;
      }
    }

    const responsavel = document.getElementById('crm-cli-resp').value.trim() || fantasia;
    const cep = document.getElementById('crm-cli-cep').value.trim();
    const endereco = document.getElementById('crm-cli-end').value.trim();
    const numero = document.getElementById('crm-cli-num').value.trim();
    const complemento = document.getElementById('crm-cli-comp').value.trim();
    const bairro = document.getElementById('crm-cli-bairro').value.trim();
    const cidade = document.getElementById('crm-cli-cid').value.trim();
    const telefone = document.getElementById('crm-cli-tel').value.trim();
    const celular = document.getElementById('crm-cli-cel').value.trim();
    const email = document.getElementById('crm-cli-email').value.trim();
    const observacao = document.getElementById('crm-cli-obs').value.trim();

    let rota_mapa = '';
    try {
      const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 6000 }));
      rota_mapa = pos.coords.latitude.toFixed(6) + ', ' + pos.coords.longitude.toFixed(6);
    } catch (e) {}
    const idclienteTemp = Math.floor(800000 + Math.random() * 190000);
    const novo = await apiPost('tbcliente', {
      idcliente: idclienteTemp,
      idempresa: vendedorAtual.idempresa || 1,
      nome,
       fantasia,
      cpfcnpj,
      telefone: celular || telefone,
      endereco,
      nr_endereco: numero,
      bairro,
      cep,
      cidade,
      complemento,
      email,
      rota_mapa,
      origem_registro: 'APP'
    });


    if (novo) {
      window.gcFecharModalCRM();
      abaAtiva = 'contatos';
      alert('Cliente salvo e enviado para sincronização com o Gold Control!');
      carregarDadosCRM();
    } else {
      alert('Erro ao salvar cliente no Supabase.');
    }
  };
  window.gcBuscarCEPCrm = async (cep) => {
    const limpa = String(cep || '').replace(/\D/g, '');
    if (limpa.length !== 8) return;
    try {
         const r = await origFetch('https://viacep.com.br/ws/' + limpa + '/json/');
      const d = await r.json();
      if (!d.erro) {
        if (d.logradouro) document.getElementById('crm-cli-end').value = d.logradouro;
        if (d.bairro) document.getElementById('crm-cli-bairro').value = d.bairro;
        if (d.localidade) document.getElementById('crm-cli-cid').value = d.localidade;
      }
    } catch (e) {}
  };
  window.gcSalvarNegocioCRM = async () => {
    const idcliente = window.gcObterIdClientePorTexto(document.getElementById('crm-neg-cli').value);
    if (!idcliente) return alert('Selecione um cliente válido da lista.');

    const idEditEl = document.getElementById('crm-neg-id-edit');
    const idEdit = idEditEl && idEditEl.value ? parseInt(idEditEl.value, 10) : null;
    const idOsSgaeEl = document.getElementById('crm-neg-idos-sgae');
    const idos_sgae = idOsSgaeEl && idOsSgaeEl.value ? idOsSgaeEl.value.trim() : '';
    const tipoDocEl = document.getElementById('crm-neg-tipo-doc');
    const tipo_documento = tipoDocEl ? tipoDocEl.value : 'ORCAMENTO';

    const titulo = document.getElementById('crm-neg-tit').value.trim();
    const valor_estimado = parseFloat(document.getElementById('crm-neg-val').value) || 0;
    const descEl = document.getElementById('crm-neg-desconto');
    const desconto = descEl ? (parseFloat(descEl.value) || 0) : 0;
    const etapa = document.getElementById('crm-neg-etapa').value;

    const obsEl = document.getElementById('crm-neg-obs');
    const pragasEl = document.getElementById('crm-tec-pragas');
    const areaIntEl = document.getElementById('crm-tec-areaint');
    const areaExtEl = document.getElementById('crm-tec-areaext');
    const portaIscasEl = document.getElementById('crm-tec-portaiscas');
    const detalhesEl = document.getElementById('crm-tec-detalhes-serv');
    const observacao = obsEl ? obsEl.value.trim() : '';
    const packTecnico = JSON.stringify({
  idos_sgae: idos_sgae,
  obs: observacao,
  desconto: desconto,
  pragas: pragasEl ? pragasEl.value.trim() : '',
  area_int: areaIntEl ? areaIntEl.value.trim() : '',
  area_ext: areaExtEl ? areaExtEl.value.trim() : '',
  porta_iscas: portaIscasEl ? portaIscasEl.value.trim() : '',
  detalhes: detalhesEl ? detalhesEl.value.trim() : ''
});
    if (!titulo) return alert('Informe o título da proposta.');
    const payload = {
      idempresa: vendedorAtual.idempresa || 1,
      idcliente,
      idvendedor: vendedorAtual.idtecnico,
      titulo,
      valor_estimado,
      tipo_documento,
      servicos_interesse: packTecnico,
      etapa: etapa === 'GANHO' ? 'PROPOSTA' : etapa
    };

    let criado = null;
    if (idEdit) {
      await apiPatch('tbcrm_negocio', `idnegocio=eq.${idEdit}`, payload);
      criado = [Object.assign({ idnegocio: idEdit }, payload)];
    } else {
      criado = await apiPost('tbcrm_negocio', payload);
    }

    await apiPost('tbcrm_historico', {
      idcliente,
      idvendedor: vendedorAtual.idtecnico,
      tipo: tipo_documento,
      comentario: (idEdit ? 'Contato evoluído para Proposta: ' : 'Nova proposta cadastrada: ') + titulo + ' (' + moeda(valor_estimado) + ') • Etapa: ' + etapa + (observacao ? ' | Obs: ' + observacao : '')
    });

    window.gcFecharModalCRM();
    abaAtiva = 'negocios';
    etapaFunilAtiva = etapa;

    if (etapa === 'GANHO' && Array.isArray(criado) && criado[0]) {
      dadosCRM.negocios.unshift(criado[0]);
      return window.gcAprovarPropostaGoldControl(criado[0].idnegocio);
    }
    carregarDadosCRM();
  };

  window.gcExportarVisitaCalendarioCelular = (titulo, dataIso, local, descricao) => {
    const inicio = new Date(dataIso);
    const fim = new Date(inicio.getTime() + 45 * 60000);
    const fmt = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const baseCal = 'https://google.com' + '/calendar/render?action=TEMPLATE';
    const urlCal = baseCal +
      '&text=' + encodeURIComponent(titulo) +
      '&dates=' + fmt(inicio) + '/' + fmt(fim) +
      '&details=' + encodeURIComponent(descricao || 'Visita agendada pelo Gold Control CRM') +
      '&location=' + encodeURIComponent(local || '');
    const win = window.open(urlCal, '_blank');
    if (!win) window.location.href = urlCal;
  };
  window.gcSalvarTarefaCRM = async () => {
    const idcliente = window.gcObterIdClientePorTexto(document.getElementById('crm-tar-cli').value);
    if (!idcliente) return alert('Selecione um cliente válido da lista.');

    const tipo = document.getElementById('crm-tar-tipo').value;
    const data_agendamento = new Date(document.getElementById('crm-tar-data').value).toISOString();
    const descricao = document.getElementById('crm-tar-desc').value.trim();
    await apiPost('tbcrm_tarefa', { idempresa: vendedorAtual.idempresa || 1, idcliente, idvendedor: vendedorAtual.idtecnico, tipo, data_agendamento, descricao });
    window.gcFecharModalCRM();
    abaAtiva = 'tarefas';
    carregarDadosCRM();

    if (confirm('Visita agendada no CRM! Deseja adicionar alarme no Calendário/Agenda do celular para tocar mesmo com o app fechado?')) {
      const cliObj = dadosCRM.clientes.find((c) => Number(c.idcliente) === Number(idcliente));
      const localStr = cliObj ? [cliObj.endereco, cliObj.cidade].filter(Boolean).join(', ') : '';
      window.gcExportarVisitaCalendarioCelular(`Visita Gold Control: ${nomeCliente(idcliente)}`, data_agendamento, localStr, descricao);
    }
  };
  window.gcSalvarNotaCRM = async () => {
    const idcliente = window.gcObterIdClientePorTexto(document.getElementById('crm-not-cli').value);
    if (!idcliente) return alert('Selecione um cliente válido da lista.');

    const comentario = document.getElementById('crm-not-txt').value.trim();
    if (!comentario) return alert('Escreva o comentário.');
    await apiPost('tbcrm_historico', { idcliente, idvendedor: vendedorAtual.idtecnico, tipo: 'NOTA', comentario });
    window.gcFecharModalCRM();
    carregarDadosCRM();
  };

  let ultimoServicoAplicadoTec = '';

window.gcMontarPackTecnicoCRM = () => {
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  const obsFinal = [val('crm-tec-detalhes-serv'), val('crm-neg-obs')].filter(Boolean).join('\n');
  const descEl = document.getElementById('crm-neg-desconto');
  return JSON.stringify({
    idos_sgae: val('crm-neg-idos-sgae'),
    obs: obsFinal,
    desconto: descEl ? (parseFloat(descEl.value) || 0) : 0,
    pragas: val('crm-tec-pragas'),
    area_int: val('crm-tec-areaint'),
    area_ext: val('crm-tec-areaext'),
    porta_iscas: val('crm-tec-portaiscas')
  });
};
  window.gcTracarRotaClienteCRM = (idcliente) => {
    const c = dadosCRM.clientes.find((x) => String(x.idcliente) === String(idcliente));
    if (!c) return alert('Cliente não encontrado.');
    const gps = String(c.rota_mapa || '').trim();
    const end = [c.endereco, c.bairro, c.cidade].filter(Boolean).join(', ');
    const destino = (gps && gps.includes(',')) ? gps.replace(/\s+/g, '') : end;
    if (!destino) return alert('Este cliente ainda não possui endereço ou coordenadas GPS cadastradas.');
    window.open('https://google.com' + encodeURIComponent(destino), '_blank');
  };
window.gcVoltarParaContatoCRM = async (idnegocio) => {
  if (!confirm('Deseja devolver este negócio para a etapa CONTATO?')) return;
  const item = dadosCRM.negocios.find((n) => String(n.idnegocio) === String(idnegocio));
  if (item) item.etapa = 'CONTATO';
  try {
    if (typeof salvarCacheOfflineCRM === 'function') salvarCacheOfflineCRM();
    else localStorage.setItem('gc_crm_dados', JSON.stringify(dadosCRM));
  } catch (e) {}
  etapaFunilAtiva = 'CONTATO';
  renderizarCRM();
  try {
    await apiPatch('tbcrm_negocio', `idnegocio=eq.${idnegocio}`, { etapa: 'CONTATO' });
    if (navigator.onLine) carregarDadosCRM();
  } catch (e) {}
};
  window.gcTocarAlarmeCRM = () => {
    try {
      const somSalvo = localStorage.getItem('gc_crm_alarme_audio');
      if (somSalvo) {
        const audio = new Audio(somSalvo);
        audio.play().catch(() => {});
        return;
      }
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    } catch (e) {}
  };

  window.gcAbrirConfigSomToqueCRM = () => {
    const area = document.getElementById('gc-crm-modal-area');
    if (!area) return;
    const vibrarAtivo = localStorage.getItem('gc_crm_vibrar_toque') !== 'N';
    const nomeSom = localStorage.getItem('gc_crm_alarme_nome') || 'Toque Padrão do Sistema';
    area.innerHTML =
      '<div onclick="if(event.target===this)window.gcFecharModalCRM()" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;">' +
        '<div style="background:#fff;border-radius:14px;padding:16px;width:100%;max-width:400px;">' +
          '<strong style="font-size:16px;display:block;margin-bottom:12px;">⚙️ Configurar Som e Toque</strong>' +
          '<div style="font-size:12px;font-weight:bold;color:#374151;margin-bottom:4px;">🔔 Som do Despertador (Tarefas / Vistorias):</div>' +
          '<div style="font-size:11px;color:#15803d;font-weight:bold;margin-bottom:6px;">Atual: ' + nomeSom + '</div>' +
          '<div style="display:flex;gap:6px;margin-bottom:12px;">' +
            '<button type="button" onclick="document.getElementById(\'crm-inp-audio\').click()" style="flex:1;padding:9px;border-radius:8px;border:1px solid #1e3a8a;background:#eff6ff;color:#1e3a8a;font-weight:bold;font-size:12px;">🎵 Escolher do Telefone</button>' +
            '<button type="button" onclick="window.gcTocarAlarmeCRM()" style="padding:9px 12px;border-radius:8px;border:0;background:#15803d;color:#fff;font-weight:bold;font-size:12px;">▶️ Testar</button>' +
            '<input id="crm-inp-audio" type="file" accept="audio/*" style="display:none;" onchange="window.gcSalvarAudioTelefoneCRM(this)">' +
          '</div>' +
          '<div style="display:flex;justify-content:flex-end;">' +
            '<button type="button" onclick="window.gcFecharModalCRM()" style="padding:9px 16px;border-radius:8px;border:0;background:#1e3a8a;color:#fff;font-weight:bold;">Concluir</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  };  
      window.gcSalvarAudioTelefoneCRM = (inp) => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    if (file.size > 2500000) return alert('Escolha um arquivo de áudio de até 2,5 MB.');
    const reader = new FileReader();

    reader.onload = (ev) => {
      try {
        localStorage.setItem('gc_crm_alarme_audio', ev.target.result);
        localStorage.setItem('gc_crm_alarme_nome', file.name);
        alert('Toque "' + file.name + '" salvo com sucesso!');
        window.gcAbrirConfigSomToqueCRM();
      } catch (e) {
        alert('Áudio muito grande para o armazenamento do navegador. Escolha um toque mais curto.');
      }
    };
    reader.readAsDataURL(file);
  };

  document.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest('button, select, input[type="checkbox"]') && localStorage.getItem('gc_crm_vibrar_toque') !== 'N') {
      if (navigator.vibrate) navigator.vibrate(25);
    }
  });

  const gcAtualizarCamposTecnicosUI = () => {
    const titInput = document.getElementById('crm-neg-tit');
    const box = document.getElementById('crm-campos-tecnicos-box');
    const tit = document.getElementById('crm-campos-tecnicos-titulo');
    const detEl = document.getElementById('crm-tec-detalhes-serv');
    const wrapPragas = document.getElementById('crm-tec-pragas-wrap');
    const wrapIscas = document.getElementById('crm-tec-portaiscas-wrap');
    if (!titInput || !box) return;

    const servInputs = Array.from(document.querySelectorAll('#crm-servicos-lista input[type="text"], .crm-serv-nome'))
      .map((i) => i.value.trim())
      .filter((v) => v && !/^R\$/i.test(v));
    const resumoLimpo = String(titInput.value || '').replace(/\(R\$[^)]+\)/g, '').replace(/\[Desc:[^\]]+\]/g, '').trim();
    const nomeCompleto = servInputs.length ? servInputs.join(' + ') : resumoLimpo;

    if (nomeCompleto.length > 2) {
      box.style.display = 'block';
      if (tit) tit.textContent = '📋 Dados Técnicos / Serviços: ' + nomeCompleto;

      const isRoedorOuMosca = /rato|roedor|desratiza|mosca|mosquito|armadilha|isca/i.test(nomeCompleto);
      const isControlePragas = /desinsetiza|dedetiza|barata|formiga|cupim|escorpi[aã]o|aranha|pulga|carrapato|praga/i.test(nomeCompleto) || isRoedorOuMosca;

      if (wrapPragas) wrapPragas.style.display = isControlePragas ? 'block' : 'none';
      if (wrapIscas) wrapIscas.style.display = isRoedorOuMosca ? 'block' : 'none';

      if (detEl) {
        detEl.placeholder = 'Detalhes técnicos / Levantamento para: ' + nomeCompleto;
        if (ultimoServicoAplicadoTec !== nomeCompleto && typeof modosAplicacaoSGAE !== 'undefined' && Array.isArray(modosAplicacaoSGAE)) {
          const modelos = servInputs.map((nomeItem) => {
            const achado = modosAplicacaoSGAE.find((m) => String(m.descricao || '').trim().toUpperCase() === nomeItem.toUpperCase());
            return achado && achado.observacao ? '[' + nomeItem + ']\n' + String(achado.observacao).trim() : '';
          }).filter(Boolean);
          if (modelos.length && (!detEl.value.trim() || detEl.dataset.auto === '1')) {
            detEl.value = modelos.join('\n\n');
            detEl.dataset.auto = '1';
          }
          ultimoServicoAplicadoTec = nomeCompleto;
        }
      }
    } else {
      box.style.display = 'none';
      ultimoServicoAplicadoTec = '';
    }
  };
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'crm-neg-tit') gcAtualizarCamposTecnicosUI();
  });
  setInterval(gcAtualizarCamposTecnicosUI, 400);

  window.gcSairDoSistemaCRM = () => {
    if (!confirm('Deseja sair do usuário atual? Para entrar novamente será necessário informar seu E-mail/Usuário e Senha.')) return;
    try { localStorage.clear(); } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
    window.location.href = window.location.origin + window.location.pathname + '?login=1';
  };
        // === DESPERTADOR DE VISITAS COM RECUPERAÇÃO DE SEGUNDO PLANO ===
  (function iniciarDespertadorVisitasCRM() {
    const checarAlarmesVisitas = () => {
      if (!vendedorAtual || !dadosCRM || !Array.isArray(dadosCRM.tarefas)) return;
      const agora = Date.now();
      const tocados = JSON.parse(localStorage.getItem('gc_alarmes_visitas_tocados') || '{}');

      dadosCRM.tarefas.forEach((t) => {
        if (t.concluida || !t.data_agendamento) return;
        const tsAgendado = new Date(t.data_agendamento).getTime();
        if (isNaN(tsAgendado)) return;

        const diff = agora - tsAgendado;
        const chave = `${t.idtarefa}_${tsAgendado}`;
        if (diff >= 0 && diff <= 15 * 60 * 1000 && !tocados[chave]) {
          tocados[chave] = true;
          localStorage.setItem('gc_alarmes_visitas_tocados', JSON.stringify(tocados));

          const clienteNome = nomeCliente(t.idcliente);
          const tituloAlerta = `⏰ Visita Agendada: ${clienteNome}`;
          const corpoAlerta = `${t.tipo || 'VISITA'} • ${t.descricao || 'Horário programado atingido.'}`;

          if (typeof window.gcTocarSomAlarmeCRM === 'function') {
            try { window.gcTocarSomAlarmeCRM(); } catch (e) {}
          }
          alert(`${tituloAlerta}\n${corpoAlerta}`);
        }
      });
    };
    setInterval(checarAlarmesVisitas, 15000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checarAlarmesVisitas();
    });
    window.addEventListener('focus', checarAlarmesVisitas);
  })();     
})();
