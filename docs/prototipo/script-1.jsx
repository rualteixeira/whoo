// atributos: type="text/x-dc" data-dc-script="" data-props="{&quot;$preview&quot;:{&quot;width&quot;:1440,&quot;height&quot;:960}}"

class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = {
      view: 'search', q: '', role: '', lead: '', minL: '0', onlyV: false, avail: '', sel: 'ana', propose: 'r1',
      reqFilter: 'all', showNew: false, nf: { cliente: '', opp: '', skills: '', vagas: '1' },
      area: 'Automação de testes web', gate: {}, me: {}, saved: false,
      toast: '', open: false, reminded: {},
      people: [
        { id: 'ana', lead: 'Paula Exemplo', name: 'Ana Exemplo', role: 'Quality Engineer', avail: 'Disponível', when: 'já', months: 1, eng: 'C1', sk: { pw: [4, 1], se: [3, 0], pm: [3, 1], ct: [2, 0], ci: [3, 1], ic: [1, 0], ui: [0, 0], ai: [2, 0] } },
        { id: 'rui', lead: 'Nuno Exemplo', name: 'Rui Exemplo', role: 'Automation Developer', avail: 'Disponível', when: 'a partir de 15 jan', months: 2, eng: 'B2', sk: { pw: [3, 1], se: [4, 1], pm: [3, 0], ct: [4, 1], ci: [2, 0], ic: [0, 0], ui: [0, 0], ai: [1, 0] } },
        { id: 'ines', lead: 'Helena Exemplo', name: 'Inês Exemplo', role: 'Test Lead', avail: 'Em projeto', when: 'até março', months: 3, eng: 'C1', sk: { pw: [3, 1], se: [2, 0], pm: [4, 1], ct: [3, 1], ci: [3, 0], ic: [2, 0], ui: [0, 0], ai: [3, 0] } },
        { id: 'marta', lead: 'Nuno Exemplo', name: 'Marta Exemplo', role: 'RPA Developer', avail: 'Disponível', when: '1 fev', months: 1, eng: 'B2', sk: { pw: [0, 0], se: [0, 0], pm: [2, 0], ct: [0, 0], ci: [2, 0], ic: [0, 0], ui: [4, 1], ai: [2, 0] } },
        { id: 'diogo', lead: 'Helena Exemplo', name: 'Diogo Exemplo', role: 'DevOps Engineer', avail: 'Em projeto', when: 'até junho', months: 7, eng: 'B2', sk: { pw: [2, 0], se: [1, 0], pm: [2, 0], ct: [1, 0], ci: [4, 0], ic: [4, 0], ui: [0, 0], ai: [1, 0] } },
        { id: 'sofia', lead: 'Paula Exemplo', name: 'Sofia Exemplo', role: 'Quality Engineer', avail: 'Disponível', when: '1 jan', months: 1, eng: 'C2', sk: { pw: [4, 0], se: [3, 0], pm: [2, 0], ct: [3, 0], ci: [2, 0], ic: [1, 0], ui: [0, 0], ai: [4, 1] } },
        { id: 'tiago', lead: 'Nuno Exemplo', name: 'Tiago Exemplo', role: 'Automation Developer', avail: 'Em projeto', when: 'até fevereiro', months: 5, eng: 'B1', sk: { pw: [3, 0], se: [4, 0], pm: [3, 0], ct: [2, 0], ci: [3, 0], ic: [2, 0], ui: [1, 0], ai: [0, 0] } },
        { id: 'carla', lead: 'Paula Exemplo', name: 'Carla Exemplo', role: 'Quality Engineer', avail: 'Disponível', when: 'já', months: 2, eng: 'B2', sk: { pw: [2, 1], se: [2, 0], pm: [3, 1], ct: [1, 0], ci: [1, 0], ic: [0, 0], ui: [2, 0], ai: [2, 0] } }
      ],
      reqs: [
        { id: 'r1', cliente: 'Cliente A', opp: 'Automação de testes web', skills: ['Playwright', 'CI/CD'], vagas: 2, state: 'aberto', age: 14, cands: ['ana'] },
        { id: 'r2', cliente: 'Cliente B', opp: 'Testes de API de pagamentos', skills: ['Testes de contrato', 'Postman'], vagas: 1, state: 'curso', age: 9, cands: ['rui', 'ines'] },
        { id: 'r3', cliente: 'Cliente C', opp: 'RPA de faturação', skills: ['UiPath'], vagas: 1, state: 'satisfeito', age: 12, cands: ['marta'], by: 'Marta Exemplo', date: '8 dez' },
        { id: 'r4', cliente: 'Cliente D', opp: 'Pipeline de qualidade', skills: ['CI/CD', 'Infraestrutura como código'], vagas: 1, state: 'aberto', age: 3, cands: [] }
      ]
    };
  }
  skills() {
    return [
      { id: 'pw', name: 'Playwright', area: 'Automação de testes web' },
      { id: 'se', name: 'Selenium', area: 'Automação de testes web' },
      { id: 'pm', name: 'Postman', area: 'Testes de API' },
      { id: 'ct', name: 'Testes de contrato', area: 'Testes de API' },
      { id: 'ci', name: 'CI/CD', area: 'DevOps' },
      { id: 'ic', name: 'Infraestrutura como código', area: 'DevOps' },
      { id: 'ui', name: 'UiPath', area: 'RPA' },
      { id: 'ai', name: 'IA aplicada a testes', area: 'IA aplicada a testes' }
    ];
  }
  areas() { return ['Automação de testes web', 'Testes de API', 'DevOps', 'RPA', 'IA aplicada a testes', 'Idiomas']; }
  norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); }
  say(msg) {
    clearTimeout(this.tt);
    this.setState({ toast: msg, open: true });
    this.tt = setTimeout(() => this.setState({ open: false }), 3200);
  }
  freshText(m) { return m === 0 ? 'Atualizado hoje' : m === 1 ? 'Atualizado há 1 mês' : 'Atualizado há ' + m + ' meses'; }
  setPerson(id, fn) { this.setState({ people: this.state.people.map((p) => (p.id === id ? fn(p) : p)) }); }
  itemsOf(area) {
    if (area === 'Idiomas') return [{ id: 'eng', name: 'Inglês', scale: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'N/A'] }];
    return this.skills().filter((k) => k.area === area).map((k) => ({ id: k.id, name: k.name, scale: ['0', '1', '2', '3', '4', 'N/A'] }));
  }
  renderVals() {
    const s = this.state;
    const skills = this.skills();
    const go = (v) => () => this.setState({ view: v });
    const staleList = s.people.filter((p) => p.months >= 3);
    const navItem = (v, label, extra) => Object.assign({ label, cls: s.view === v || (v === 'search' && s.view === 'ficha') ? 'nav-link active' : 'nav-link', cur: (s.view === v || (v === 'search' && s.view === 'ficha')) ? 'page' : undefined, go: (e) => { if (e && e.preventDefault) e.preventDefault(); this.setState({ view: v }); }, hasBadge: false, badge: '' }, extra || {});
    const openReqs = s.reqs.filter((r) => r.state !== 'satisfeito').length;

    // Pesquisa
    const terms = s.q.split(/[,;]+/).map((t) => this.norm(t)).filter(Boolean);
    const minL = Number(s.minL);
    let rows = s.people.filter((p) => (!s.role || p.role === s.role) && (!s.lead || p.lead === s.lead) && (!s.avail || p.avail === s.avail)).map((p) => {
      let ok = true, sum = 0; const chips = [];
      terms.forEach((t) => {
        let best = null;
        skills.filter((k) => this.norm(k.name).includes(t)).forEach((k) => {
          const e = p.sk[k.id];
          if (!e || e[0] < Math.max(minL, 1) || (s.onlyV && !e[1])) return;
          if (!best || e[0] > best.l) best = { l: e[0], v: e[1], name: k.name };
        });
        if (!best) ok = false; else { sum += best.l; chips.push(best); }
      });
      if (!terms.length) {
        Object.keys(p.sk).filter((id) => p.sk[id][0] > 0).sort((a, b) => p.sk[b][0] - p.sk[a][0]).slice(0, 3).forEach((id) => chips.push({ l: p.sk[id][0], v: p.sk[id][1], name: skills.find((k) => k.id === id).name }));
      }
      return { p, ok, score: terms.length ? Math.round(sum / (4 * terms.length) * 100) : -1, chips };
    }).filter((x) => x.ok);
    rows = rows.sort((a, b) => (terms.length ? (b.score - a.score || a.p.months - b.p.months) : a.p.name.localeCompare(b.p.name)));
    const rowVals = rows.map((x) => ({
      name: x.p.name, role: x.p.role, lead: x.p.lead, avail: x.p.avail === 'Disponível' ? 'Disponível ' + x.p.when : 'Em projeto, ' + x.p.when,
      score: x.score >= 0 ? 'Adequação ' + x.score + '%' : '',
      chips: x.chips.map((c) => ({ label: c.name + ' ' + c.l + (c.v ? ' · validado' : ' · declarado'), cls: c.v ? 'tag' : 'tag tag-line' })),
      stale: x.p.months >= 3, fresh: this.freshText(x.p.months),
      open: (e) => { if (e && e.preventDefault) e.preventDefault(); this.setState({ view: 'ficha', sel: x.p.id }); }
    }));

    // Ficha
    const fp = s.people.find((p) => p.id === s.sel) || s.people[0];
    const ficha = {
      name: fp.name, role: fp.role, lead: fp.lead, eng: fp.eng, stale: fp.months >= 3, fresh: this.freshText(fp.months),
      avail: fp.avail === 'Disponível' ? 'Disponível ' + fp.when : 'Em projeto, ' + fp.when,
      rows: skills.filter((k) => fp.sk[k.id]).map((k) => {
        const e = fp.sk[k.id];
        return { name: k.name, area: k.area, level: e[0], status: e[1] ? 'Validado' : 'Declarado', cls: e[1] ? 'tag' : 'tag tag-line', canValidate: !e[1] && e[0] > 0,
          validate: () => { this.setPerson(fp.id, (p) => Object.assign({}, p, { sk: Object.assign({}, p.sk, { [k.id]: [e[0], 1] }) })); this.say('Nível validado e registado na auditoria.'); } };
      }),
      remindLabel: s.reminded[fp.id] ? 'Lembrete enviado' : 'Enviar lembrete por Teams',
      remind: () => { this.setState({ reminded: Object.assign({}, s.reminded, { [fp.id]: true }) }); this.say('Lembrete enviado a ' + fp.name + ' por Teams e email, com cópia ao team lead (' + fp.lead + ').'); }
    };
    const proposeOptions = s.reqs.filter((r) => r.state !== 'satisfeito').map((r) => ({ id: r.id, label: r.cliente + ' · ' + r.opp }));

    // Pedidos
    const counts = { all: s.reqs.length, aberto: 0, curso: 0, satisfeito: 0 };
    s.reqs.forEach((r) => { counts[r.state]++; });
    const pipe = [['all', 'Todos'], ['aberto', 'Abertos'], ['curso', 'Em curso'], ['satisfeito', 'Satisfeitos']].map(([k, n]) => ({ name: n, count: String(counts[k]), pressed: s.reqFilter === k ? 'true' : 'false', pick: () => this.setState({ reqFilter: k }) }));
    const labels = { aberto: 'Aberto', curso: 'Em curso', satisfeito: 'Satisfeito' };
    const accents = { aberto: 'var(--action)', curso: 'var(--warn)', satisfeito: 'var(--ok)' };
    const reqCards = s.reqs.filter((r) => s.reqFilter === 'all' || r.state === s.reqFilter).map((r) => ({
      title: r.cliente + ' · ' + r.opp, vagas: r.vagas, vagasLabel: r.vagas === 1 ? 'pessoa' : 'pessoas',
      skills: r.skills.map((n) => ({ name: n })), stateLabel: labels[r.state], stateCls: r.state === 'satisfeito' ? 'tag' : r.state === 'curso' ? 'tag tag-warn' : 'tag tag-action',
      style: { '--accent': accents[r.state] }, age: r.age === 0 ? 'Registado hoje' : 'Aberto há ' + r.age + ' dias',
      done: r.state === 'satisfeito', doneText: 'Satisfeito por ' + r.by + ' em ' + r.date + '.',
      hasCands: r.cands.length > 0,
      cands: r.cands.map((id) => { const p = s.people.find((x) => x.id === id); return { name: p.name, canAssign: r.state !== 'satisfeito',
        assign: () => { this.setState({ reqs: s.reqs.map((q) => (q.id === r.id ? Object.assign({}, q, { state: 'satisfeito', by: p.name, date: '17 dez' }) : q)) }); this.setPerson(id, (x) => Object.assign({}, x, { avail: 'Em projeto', when: 'a definir' })); this.say('Pedido satisfeito por ' + p.name + '. Ficou registado quem e quando.'); } }; }),
      canSearch: r.state !== 'satisfeito', canStart: r.state === 'aberto',
      search: () => this.setState({ view: 'search', q: r.skills.join(', '), role: '', minL: '2', avail: '', onlyV: false, propose: r.id }),
      start: () => { this.setState({ reqs: s.reqs.map((q) => (q.id === r.id ? Object.assign({}, q, { state: 'curso' }) : q)) }); this.say('Pedido passou a em curso.'); }
    }));

    // Perfil
    const itemsFor = (a) => this.itemsOf(a);
    const areaStat = (a) => {
      const items = itemsFor(a); const g = s.gate[a];
      const ans = items.filter((i) => s.me[i.id]).length;
      const done = a === 'Idiomas' ? ans === items.length : g === 'nao' || (g === 'sim' && ans === items.length);
      return { items, g, ans, done };
    };
    const areaTiles = this.areas().map((a, i) => {
      const st = areaStat(a);
      const meta = a === 'Idiomas' ? (st.done ? 'Concluída' : 'Por responder') : st.g === 'nao' ? 'Sem experiência' : !st.g ? 'Por responder' : st.done ? 'Concluída' : 'Em curso';
      const share = st.g === 'nao' ? 100 : st.items.length ? Math.round(st.ans / st.items.length * 100) : 0;
      return { name: a, count: st.g === 'nao' ? '–' : st.ans + '/' + st.items.length, meta, pressed: s.area === a ? 'true' : 'false', style: { '--share': share + '%' }, pick: () => this.setState({ area: a }) };
    });
    const doneAreas = this.areas().filter((a) => areaStat(a).done).length;
    const cur = areaStat(s.area);
    const isIdiomas = s.area === 'Idiomas';
    const area = {
      name: s.area, hasGate: !isIdiomas, gateSim: cur.g === 'sim', gateNao: cur.g === 'nao',
      setSim: () => this.setState({ gate: Object.assign({}, s.gate, { [s.area]: 'sim' }) }),
      setNao: () => this.setState({ gate: Object.assign({}, s.gate, { [s.area]: 'nao' }) }),
      open: isIdiomas || cur.g === 'sim', closed: !isIdiomas && cur.g === 'nao',
      items: cur.items.map((it) => ({ id: it.id, name: it.name, picks: it.scale.map((l) => ({ label: l, checked: s.me[it.id] === l, pick: () => this.setState({ me: Object.assign({}, s.me, { [it.id]: l }) }) })) })),
      hint: isIdiomas ? 'Escala europeia de referência para línguas, de A1 a C2.' : 'Níveis de 0 a 4, ou N/A se não se aplica. A definição de cada nível ainda está por confirmar.'
    };
    const profBanner = s.saved ? 'Perfil guardado hoje. A próxima revisão fica marcada para daqui a 3 meses.' : 'A tua última revisão foi há 4 meses. Revê as áreas em que trabalhaste e guarda.';

    // Frescura
    const freshPct = Math.round((s.people.length - staleList.length) / s.people.length * 100) + '%';
    const remindedCount = Object.keys(s.reminded).length;
    const staleRows = staleList.slice().sort((a, b) => b.months - a.months).map((p) => ({
      name: p.name, role: p.role, lead: p.lead, when: 'há ' + p.months + ' meses', sent: !!s.reminded[p.id], label: s.reminded[p.id] ? 'Lembrete enviado' : 'Enviar lembrete',
      open: (e) => { if (e && e.preventDefault) e.preventDefault(); this.setState({ view: 'ficha', sel: p.id }); },
      remind: () => { this.setState({ reminded: Object.assign({}, s.reminded, { [p.id]: true }) }); this.say('Lembrete enviado a ' + p.name + ', com cópia a ' + p.lead + '.'); }
    }));

    return {
      navMain: [navItem('search', 'Pesquisa'), navItem('req', 'Pedidos de recursos', { hasBadge: openReqs > 0, badge: String(openReqs) + ' por satisfazer' }), navItem('prof', 'O meu perfil')],
      navMgr: [navItem('fresh', 'Atualização', { hasBadge: staleList.length > 0, badge: String(staleList.length) })],
      isSearch: s.view === 'search', isFicha: s.view === 'ficha', isReq: s.view === 'req', isProf: s.view === 'prof', isFresh: s.view === 'fresh',
      q: s.q, role: s.role, lead: s.lead, setLead: (e) => this.setState({ lead: e.target.value }), minL: s.minL, avail: s.avail, onlyV: s.onlyV,
      setQ: (e) => this.setState({ q: e.target.value }), setRole: (e) => this.setState({ role: e.target.value }), setMin: (e) => this.setState({ minL: e.target.value }),
      setAvail: (e) => this.setState({ avail: e.target.value }), anyLevel: !s.onlyV, setAnyLevel: () => this.setState({ onlyV: false }), setOnlyV: () => this.setState({ onlyV: true }),
      rows: rowVals, noRows: rowVals.length === 0, resultText: rowVals.length + ' de ' + s.people.length + ' colaboradores' + (terms.length ? ' correspondem, por ordem de adequação.' : '.'),
      goNewReq: () => this.setState({ view: 'req', showNew: true }),
      ficha, proposeOptions, propose: s.propose, setPropose: (e) => this.setState({ propose: e.target.value }),
      backSearch: go('search'),
      doPropose: () => {
        const r = s.reqs.find((x) => x.id === s.propose) || s.reqs.find((x) => x.state !== 'satisfeito');
        if (!r) { this.say('Não há pedidos por satisfazer.'); return; }
        if (r.cands.indexOf(fp.id) >= 0) { this.say(fp.name + ' já foi proposta para este pedido.'); return; }
        this.setState({ reqs: s.reqs.map((q) => (q.id === r.id ? Object.assign({}, q, { cands: q.cands.concat([fp.id]) }) : q)) });
        this.say(fp.name + ' proposta para ' + r.cliente + '.');
      },
      pipe, reqCards, noReqs: reqCards.length === 0, showNew: s.showNew, nf: s.nf,
      openNew: () => this.setState({ showNew: true }), closeNew: () => this.setState({ showNew: false }), hideNew: !s.showNew,
      setCliente: (e) => this.setState({ nf: Object.assign({}, s.nf, { cliente: e.target.value }) }),
      setOpp: (e) => this.setState({ nf: Object.assign({}, s.nf, { opp: e.target.value }) }),
      setSkills: (e) => this.setState({ nf: Object.assign({}, s.nf, { skills: e.target.value }) }),
      setVagas: (e) => this.setState({ nf: Object.assign({}, s.nf, { vagas: e.target.value }) }),
      createReq: () => {
        const sk = s.nf.skills.split(',').map((t) => t.trim()).filter(Boolean);
        if (!s.nf.cliente.trim() || !s.nf.opp.trim() || !sk.length) { this.say('Preenche cliente, oportunidade e pelo menos uma competência.'); return; }
        const n = Math.max(1, parseInt(s.nf.vagas, 10) || 1);
        this.setState({ reqs: [{ id: 'r' + (s.reqs.length + 1), cliente: s.nf.cliente.trim(), opp: s.nf.opp.trim(), skills: sk, vagas: n, state: 'aberto', age: 0, cands: [] }].concat(s.reqs), nf: { cliente: '', opp: '', skills: '', vagas: '1' }, showNew: false, reqFilter: 'all' });
        this.say('Pedido registado. Já podes procurar candidatos.');
      },
      areaTiles, area, doneAreas, progStyle: { width: Math.round(doneAreas / 6 * 100) + '%' }, profBanner,
      saveProfile: () => {
        const sk = {};
        skills.forEach((k) => { const v = s.me[k.id]; if (v && v !== 'N/A') sk[k.id] = [Number(v), 0]; });
        const mine = { id: 'eu', lead: 'Paula Exemplo', name: 'Utilizador Exemplo', role: 'Quality Engineer', avail: 'Disponível', when: 'já', months: 0, eng: s.me.eng && s.me.eng !== 'N/A' ? s.me.eng : 'B2', sk };
        const has = s.people.some((p) => p.id === 'eu');
        this.setState({ saved: true, people: has ? s.people.map((p) => (p.id === 'eu' ? mine : p)) : s.people.concat([mine]) });
        this.say('Perfil guardado. Já aparece na pesquisa com níveis declarados.');
      },
      freshPct, staleCount: staleList.length, remindedCount, staleRows, noStale: staleRows.length === 0,
      remindAll: () => { const m = {}; staleList.forEach((p) => { m[p.id] = true; }); this.setState({ reminded: Object.assign({}, s.reminded, m) }); this.say('Lembretes enviados a ' + staleList.length + ' pessoas por Teams e email, com cópia aos team leads.'); },
      toast: s.toast, toastOpen: s.open ? 'true' : 'false'
    };
  }
}
