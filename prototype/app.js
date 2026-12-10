(() => {
  const STORAGE_KEY = 'aicogni_mvp_v1';
  const STAGES = ['inspiration', 'design', 'test'];
  const STAGE_NAMES = { inspiration: '灵感卡', design: '设计卡', test: '测试卡' };

  const state = loadState();
  let currentStep = 0;

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const toastEl = $('#toast');

  function defaultState() {
    return {
      projectId: 'PRJ-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
      shared: { project_name: '', creator_name: '', project_date: '', project_type: '' },
      drafts: { inspiration: {}, design: {}, test: {} },
      submissions: { inspiration: null, design: null, test: null },
      polished: { inspiration: null, design: null, test: null },
      meta: { updatedAt: null }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return { ...defaultState(), ...parsed, shared: { ...defaultState().shared, ...(parsed.shared || {}) } };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    state.meta.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  function getForm(step) { return $('#step-' + step); }
  function getStage(step) { return STAGES[step]; }

  function collectForm(form) {
    const data = {};
    const fields = $$('input, select, textarea', form);
    for (const el of fields) {
      if (!el.name) continue;
      if (el.type === 'checkbox') {
        if (!Array.isArray(data[el.name])) data[el.name] = [];
        if (el.checked) data[el.name].push(el.value);
      } else if (el.type === 'radio') {
        if (el.checked) data[el.name] = el.value;
      } else {
        data[el.name] = el.value;
      }
    }
    return data;
  }

  function fillForm(form, data) {
    if (!data) return;
    const fields = $$('input, select, textarea', form);
    for (const el of fields) {
      if (!el.name || !(el.name in data)) continue;
      const v = data[el.name];
      if (el.type === 'checkbox') {
        el.checked = Array.isArray(v) ? v.includes(el.value) : Boolean(v);
      } else if (el.type === 'radio') {
        el.checked = el.value === v;
      } else {
        el.value = v ?? '';
      }
    }
  }

  function syncSharedFromForm(form) {
    $$('[data-shared]', form).forEach(el => {
      const key = el.dataset.shared;
      if (key) state.shared[key] = el.value;
    });
  }

  function applySharedToAll() {
    $$('[data-shared]').forEach(el => {
      const key = el.dataset.shared;
      if (key && state.shared[key] !== undefined) el.value = state.shared[key];
    });
  }

  function validateForm(form) {
    let ok = true;
    const required = $$('[required]', form);
    required.forEach(el => {
      const empty = !String(el.value || '').trim();
      el.classList.toggle('invalid', empty);
      if (empty) ok = false;
    });
    if (!ok) {
      const first = $('.invalid', form);
      if (first) first.focus();
      toast('请先补全必填项');
    }
    return ok;
  }

  function setStep(n) {
    currentStep = Math.max(0, Math.min(2, n));
    $$('.form-step').forEach((el, i) => el.classList.toggle('hidden', i !== currentStep));
    $$('.step').forEach((el, i) => {
      el.classList.toggle('active', i === currentStep);
      el.classList.toggle('done', i < currentStep || !!state.submissions[STAGES[i]]);
    });
    $('#side-stage').textContent = STAGE_NAMES[getStage(currentStep)];
    $('#kpi-step').textContent = (currentStep + 1) + '/3';
    ['f0','f1','f2'].forEach((id, i) => {
      const li = $('#' + id);
      li.classList.toggle('on', i === currentStep);
      li.classList.toggle('done', !!state.submissions[STAGES[i]] && i !== currentStep);
      li.querySelector('.ic').textContent = state.submissions[STAGES[i]] ? '✓' : String(i + 1);
    });
    $('#f3').classList.toggle('done', Object.values(state.polished).some(Boolean));
    $('#f4').classList.toggle('done', STAGES.every(s => !!state.submissions[s]));
    renderSide();
    renderPolish();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function statusBadge(kind, text) {
    return `<span class="status ${kind}"><span class="dot"></span>${escapeHtml(text)}</span>`;
  }

  function renderSide() {
    const stage = getStage(currentStep);
    const draft = state.drafts[stage] && Object.keys(state.drafts[stage]).length > 0;
    const submitted = !!state.submissions[stage];
    const polished = !!state.polished[stage];
    const submittedCount = STAGES.filter(s => !!state.submissions[s]).length;
    const polishedCount = STAGES.filter(s => !!state.polished[s]).length;

    $('#side-project-id').textContent = state.projectId;
    $('#side-draft').innerHTML = draft ? statusBadge('ok', '已保存') : statusBadge('draft', '未保存');
    $('#side-submit').innerHTML = submitted ? statusBadge('ok', '已提交') : statusBadge('draft', '未提交');
    $('#side-polish').innerHTML = polished ? statusBadge('ok', '已生成') : (submitted ? statusBadge('pending', '处理中/待触发') : statusBadge('muted-status', '待触发'));
    $('#kpi-submitted').textContent = String(submittedCount);
    $('#kpi-polished').textContent = String(polishedCount);

    STAGES.forEach((s, i) => {
      const el = $('#draft-status-' + i);
      if (!el) return;
      if (state.submissions[s]) el.textContent = '已提交：' + formatTime(state.submissions[s].submittedAt);
      else if (state.drafts[s] && Object.keys(state.drafts[s]).length) el.textContent = '草稿已保存：' + formatTime(state.drafts[s]._savedAt);
      else el.textContent = '草稿未保存';
    });
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const p = n => String(n).padStart(2, '0');
      return `${d.getMonth()+1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    } catch { return iso; }
  }

  function renderPolish() {
    const stage = getStage(currentStep);
    const p = state.polished[stage];
    const out = $('#polish-output');
    const empty = $('#polish-empty');
    if (!p) {
      out.classList.add('hidden');
      out.textContent = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    out.classList.remove('hidden');
    out.textContent = p.text;
  }

  function saveDraft(step, silent) {
    const form = getForm(step);
    const stage = getStage(step);
    syncSharedFromForm(form);
    const data = collectForm(form);
    data._savedAt = new Date().toISOString();
    state.drafts[stage] = data;
    saveState();
    applySharedToAll();
    renderSide();
    if (!silent) toast('草稿已保存');
  }

  function mockPolish(stage, raw) {
    const name = state.shared.project_name || raw.project_name || '未命名项目';
    const type = state.shared.project_type || raw.project_type || '作品';
    const creator = state.shared.creator_name || raw.creator_name || '创造者';
    if (stage === 'inspiration') {
      const sources = (raw.inspiration_source || []).join('、') || '未填写';
      return [
        `【润色建议｜灵感卡】`,
        `项目「${name}」（${type}，${creator}）的灵感来源为：${sources}。`,
        `核心问题：${(raw.problem || '（待补充）').trim()}`,
        `价值说明：${(raw.why || '建议补充影响范围、发生频率与解决后的收益。').trim()}`,
        `建议：问题表述尽量包含“目标用户 + 具体场景 + 可衡量的困扰”，便于后续设计聚焦 MVP。`
      ].join('\n');
    }
    if (stage === 'design') {
      const caps = (raw.ai_capability || []).join('、') || '待明确';
      return [
        `【润色建议｜设计卡】`,
        `「${name}」定位为一个面向${raw.user_role || '目标用户'}的${type}。`,
        `一句话定义：${(raw.one_liner || '（待补充）').trim()}`,
        `AI 能力：${caps}。`,
        `MVP 建议：优先打通“${raw.feature1_name || '核心功能1'}”的完整闭环（输入→AI处理→结果展示），其余功能放入下一版。`,
        `交付检查：确保核心路径可运行、异常输入有提示、演示数据可复现。`
      ].join('\n');
    }
    const checks = (raw.core_check || []).length;
    return [
      `【润色建议｜测试卡】`,
      `作品「${name}」当前测试结论：${labelResult(raw.final_result)}，核心检查通过 ${checks}/7 项。`,
      `核心任务：${(raw.one_thing || '（待补充）').trim()}`,
      `主要风险：${(raw.core_issues || raw.abnormal_issues || raw.ux_stuck || '暂无明显阻塞，建议按展示脚本完整彩排一次。').trim()}`,
      `路演建议：开场先讲用户问题，再演示“一件最重要的事”的完整闭环，最后展示结果与价值。`
    ].join('\n');
  }

  function labelResult(v) {
    return ({ green: '🟢 可以展示', yellow: '🟡 修完再展示', red: '🔴 暂停展示' })[v] || v || '未选择';
  }

  async function submitStep(step) {
    const form = getForm(step);
    const stage = getStage(step);
    if (!validateForm(form)) return;

    syncSharedFromForm(form);
    const raw = collectForm(form);
    raw._savedAt = new Date().toISOString();
    state.drafts[stage] = raw;
    state.submissions[stage] = { submittedAt: new Date().toISOString(), payload: raw, schemaVersion: stage + '/v1' };
    saveState();
    applySharedToAll();
    renderSide();
    toast(STAGE_NAMES[stage] + '已提交，正在生成润色…');

    // Simulate async LLM polish
    $('#side-polish').innerHTML = statusBadge('pending', '润色中');
    await new Promise(r => setTimeout(r, 900));
    state.polished[stage] = {
      polishedAt: new Date().toISOString(),
      model: 'mock-llm',
      text: mockPolish(stage, raw)
    };
    saveState();
    renderSide();
    renderPolish();
    toast(STAGE_NAMES[stage] + '润色完成');

    if (step < 2) setStep(step + 1);
  }

  function bind() {
    $$('.step').forEach(btn => btn.addEventListener('click', () => {
      saveDraft(currentStep, true);
      setStep(Number(btn.dataset.step));
    }));

    $$('.form-step').forEach((form, idx) => {
      form.addEventListener('submit', (e) => { e.preventDefault(); submitStep(idx); });
      form.addEventListener('input', (e) => {
        const t = e.target;
        if (t.matches('[data-shared]')) { syncSharedFromForm(form); applySharedToAll(); }
        if (t.classList.contains('invalid') && String(t.value).trim()) t.classList.remove('invalid');
      });
      form.addEventListener('change', (e) => {
        const t = e.target;
        if (t.matches('[data-shared]')) { syncSharedFromForm(form); applySharedToAll(); applyTypeVisibility(); }
      });
    });

    $$('[data-action="save"]').forEach(btn => btn.addEventListener('click', () => saveDraft(Number(btn.dataset.step), false)));
    $$('[data-action="prev"]').forEach(btn => btn.addEventListener('click', () => { saveDraft(currentStep, true); setStep(Number(btn.dataset.step) - 1); }));

    $('#gen-prompt').addEventListener('click', () => {
      const d = collectForm(getForm(1));
      const name = state.shared.project_name || '____';
      const type = state.shared.project_type || 'AI';
      const user = d.user_role || '目标用户';
      const problem = (state.drafts.inspiration && state.drafts.inspiration.problem) || '____';
      const caps = (d.ai_capability || []).join('、') || '合适的AI能力';
      const f1 = d.feature1_name || '核心功能';
      const prompt = `请根据以上AI创造说明书，帮助我创造一个完整的${type}作品「${name}」。\n\n目标用户：${user}\n要解决的问题：${problem}\n核心功能优先：${f1}\n需要体现的AI能力：${caps}\n\n要求：\n1. 实现核心功能，优先完成MVP版本\n2. 保证作品可以运行\n3. 界面简单易用\n4. 符合目标用户需求\n5. 对异常输入给出友好提示`;
      $('#ai_prompt').value = prompt;
      saveDraft(1, true);
      toast('已生成指令草案');
    });

    $('#export-json').addEventListener('click', () => {
      saveDraft(currentStep, true);
      const payload = {
        exportedAt: new Date().toISOString(),
        projectId: state.projectId,
        shared: state.shared,
        submissions: state.submissions,
        drafts: state.drafts,
        polished: state.polished
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `aicogni-${state.projectId}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('已导出 JSON');
    });

    $('#reset-all').addEventListener('click', () => {
      if (!confirm('确定清空本地草稿、提交和润色结果吗？')) return;
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    });
  }

  function applyTypeVisibility() {
    const type = state.shared.project_type || $('#project_type').value || '';
    const isGame = type === 'AI游戏';
    const isAgent = type === 'AI智能体 Agent';
    const isWeb = ['AI网站', 'AI工具', 'AI应用', '其他'].includes(type);
    $('#spec-game').classList.toggle('hidden', !isGame);
    $('#spec-agent').classList.toggle('hidden', !isAgent);
    $('#spec-web').classList.toggle('hidden', !isWeb);
    $('#ptype-label').textContent = type || '未选择';
    $('#spec-badge').textContent = type ? ('当前：' + type) : '按作品类型显示';
  }

  function restore() {
    STAGES.forEach((stage, i) => fillForm(getForm(i), state.drafts[stage]));
    applySharedToAll();
    // Ensure shared takes precedence for shared fields
    applySharedToAll();
    applyTypeVisibility();
    renderSide();
    renderPolish();
  }

  function init() {
    bind();
    restore();
    // refresh dynamic labels when shared changes
    $$('[data-shared]').forEach(el => el.addEventListener('change', applyTypeVisibility));
    setStep(0);
  }

  init();
})();
