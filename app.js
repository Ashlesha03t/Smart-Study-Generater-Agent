/* ══════════════════════════════════════════════════════════
   Smart Study Generator — IBM WatsonX Integration
   ══════════════════════════════════════════════════════════ */

// ── DOM refs ──────────────────────────────────────────────
const apiKeyEl         = document.getElementById('apiKey');
const projectIdEl      = document.getElementById('projectId');
const modelIdEl        = document.getElementById('modelId');
const studyInputEl     = document.getElementById('studyInput');
const outputTypeEl     = document.getElementById('outputType');
const difficultyEl     = document.getElementById('difficulty');
const languageEl       = document.getElementById('language');

const testConnectionBtn = document.getElementById('testConnectionBtn');
const generateBtn       = document.getElementById('generateBtn');
const clearBtn          = document.getElementById('clearBtn');
const copyBtn           = document.getElementById('copyBtn');
const downloadBtn       = document.getElementById('downloadBtn');

const connectionStatus  = document.getElementById('connectionStatus');
const loadingIndicator  = document.getElementById('loadingIndicator');
const outputContent     = document.getElementById('outputContent');
const outputLabel       = document.getElementById('outputLabel');

// ── Persist API config to sessionStorage ──────────────────
apiKeyEl.addEventListener('change',    () => sessionStorage.setItem('ssg_apiKey',    apiKeyEl.value));
projectIdEl.addEventListener('change', () => sessionStorage.setItem('ssg_projectId', projectIdEl.value));
modelIdEl.addEventListener('change',   () => sessionStorage.setItem('ssg_model',     modelIdEl.value));

window.addEventListener('DOMContentLoaded', () => {
  apiKeyEl.value    = sessionStorage.getItem('ssg_apiKey')    || '';
  projectIdEl.value = sessionStorage.getItem('ssg_projectId') || '';
  modelIdEl.value   = sessionStorage.getItem('ssg_model')     || modelIdEl.value;
});

// ── IBM WatsonX token helper ───────────────────────────────
async function getIAMToken(apiKey) {
  const resp = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${encodeURIComponent(apiKey)}`
  });
  if (!resp.ok) throw new Error(`IAM token error: ${resp.status} ${resp.statusText}`);
  const data = await resp.json();
  return data.access_token;
}

// ── Call WatsonX text generation API ──────────────────────
async function callWatsonX({ apiKey, projectId, modelId, prompt }) {
  const token = await getIAMToken(apiKey);

  const body = {
    model_id: modelId,
    input: prompt,
    parameters: {
      decoding_method: 'greedy',
      max_new_tokens: 1200,
      min_new_tokens: 60,
      repetition_penalty: 1.1,
      stop_sequences: []
    },
    project_id: projectId
  };

  const resp = await fetch(
    'https://us-south.ml.cloud.ibm.com/ml/v1/text/generation?version=2023-05-29',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(body)
    }
  );

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.errors?.[0]?.message || `WatsonX error: ${resp.status}`);
  }

  const data = await resp.json();
  return data.results?.[0]?.generated_text || '';
}

// ── Build prompt by output type ────────────────────────────
function buildPrompt(topic, outputType, difficulty, language) {
  const lvl  = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  const lang = language;

  const base = `You are an expert educational assistant. Respond in ${lang}. Target level: ${lvl}.`;

  const prompts = {
    summary: `${base}
Create a clear, well-structured SUMMARY of the following topic or text.
Include: an introduction, main concepts, and a conclusion.
Topic/Text: ${topic}
Summary:`,

    flashcards: `${base}
Generate 8 FLASHCARDS for studying the following topic.
Format each flashcard exactly as:
Q: [question]
A: [answer]
---
Topic: ${topic}
Flashcards:`,

    quiz: `${base}
Create a 5-question MULTIPLE CHOICE QUIZ on the following topic.
Format each question exactly as:
Q[n]: [question]
a) [option]
b) [option]
c) [option]
d) [option]
Answer: [letter]
---
Topic: ${topic}
Quiz:`,

    studyplan: `${base}
Create a structured 7-DAY STUDY PLAN for the following topic.
For each day specify: focus area, activities, and estimated time.
Topic: ${topic}
Study Plan:`,

    keypoints: `${base}
List the 10 most important KEY POINTS about the following topic.
Use clear bullet points. Each point should be concise but informative.
Topic: ${topic}
Key Points:`,

    mindmap: `${base}
Create a MIND MAP OUTLINE for the following topic.
Use indented text to show hierarchy (main topic → subtopics → details).
Topic: ${topic}
Mind Map:`
  };

  return prompts[outputType] || prompts.summary;
}

// ── Format raw output into HTML ────────────────────────────
function formatOutput(raw, outputType) {
  const lines = raw.trim().split('\n').filter(l => l.trim());

  if (outputType === 'flashcards') {
    let html = '';
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (line.startsWith('Q:')) {
        const q = line.slice(2).trim();
        const a = (lines[i + 1] || '').replace(/^A:/i, '').trim();
        html += `<div class="flashcard"><div class="q">Q: ${escHtml(q)}</div><div class="a">A: ${escHtml(a)}</div></div>`;
        i += 2;
        // skip separator
        if (lines[i] && lines[i].trim() === '---') i++;
      } else {
        i++;
      }
    }
    return html || `<pre>${escHtml(raw.trim())}</pre>`;
  }

  if (outputType === 'quiz') {
    const blocks = raw.trim().split(/\n---\n/);
    let html = '';
    blocks.forEach(block => {
      const bLines = block.trim().split('\n');
      if (!bLines[0]) return;
      const qLine   = bLines[0].replace(/^Q\d+:\s*/i, '').trim();
      const options = bLines.slice(1).filter(l => /^[a-d]\)/i.test(l.trim()));
      const ansLine = bLines.find(l => /^Answer:/i.test(l.trim()));
      const answer  = ansLine ? ansLine.replace(/^Answer:\s*/i, '').trim() : '';

      html += `<div class="quiz-item">
        <div class="q">${escHtml(qLine)}</div>
        <ul class="options">${options.map(o => `<li>${escHtml(o.replace(/^[a-d]\)\s*/i,''))}</li>`).join('')}</ul>
        ${answer ? `<div class="answer">✓ Answer: ${escHtml(answer)}</div>` : ''}
      </div>`;
    });
    return html || `<pre>${escHtml(raw.trim())}</pre>`;
  }

  // Default: convert markdown-like text to HTML
  let html = '';
  lines.forEach(line => {
    if (/^#{1,2}\s/.test(line)) {
      html += `<h3>${escHtml(line.replace(/^#+\s*/, ''))}</h3>`;
    } else if (/^#{3,}\s/.test(line)) {
      html += `<h4>${escHtml(line.replace(/^#+\s*/, ''))}</h4>`;
    } else if (/^[-*•]\s/.test(line)) {
      html += `<ul><li>${escHtml(line.replace(/^[-*•]\s*/, ''))}</li></ul>`;
    } else if (/^\d+[.)]\s/.test(line)) {
      html += `<p style="padding-left:18px">${escHtml(line)}</p>`;
    } else {
      html += `<p>${escHtml(line)}</p>`;
    }
  });
  // Merge consecutive <ul> items
  html = html.replace(/<\/ul><ul>/g, '');
  return html;
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Show / hide helpers ────────────────────────────────────
function showStatus(msg, type) {
  connectionStatus.textContent = msg;
  connectionStatus.className = `status-msg ${type}`;
  connectionStatus.classList.remove('hidden');
}
function hideStatus() { connectionStatus.classList.add('hidden'); }

function setLoading(on) {
  loadingIndicator.classList.toggle('hidden', !on);
  generateBtn.disabled = on;
  if (on) {
    outputContent.innerHTML = '';
  }
}

// ── Test Connection ────────────────────────────────────────
testConnectionBtn.addEventListener('click', async () => {
  const apiKey    = apiKeyEl.value.trim();
  const projectId = projectIdEl.value.trim();

  if (!apiKey || !projectId) {
    showStatus('Please enter both API Key and Project ID.', 'error');
    return;
  }

  testConnectionBtn.disabled = true;
  testConnectionBtn.textContent = 'Testing…';
  hideStatus();

  try {
    await getIAMToken(apiKey);
    showStatus('✓ Connection successful! WatsonX API is reachable.', 'success');
  } catch (err) {
    showStatus(`✗ Connection failed: ${err.message}`, 'error');
  } finally {
    testConnectionBtn.disabled = false;
    testConnectionBtn.textContent = 'Test Connection';
  }
});

// ── Generate ───────────────────────────────────────────────
generateBtn.addEventListener('click', async () => {
  const apiKey     = apiKeyEl.value.trim();
  const projectId  = projectIdEl.value.trim();
  const modelId    = modelIdEl.value;
  const topic      = studyInputEl.value.trim();
  const outputType = outputTypeEl.value;
  const difficulty = difficultyEl.value;
  const language   = languageEl.value;

  // Validate
  if (!apiKey || !projectId) {
    showStatus('Please configure your IBM Cloud API Key and Project ID first.', 'error');
    return;
  }
  if (!topic) {
    studyInputEl.focus();
    studyInputEl.style.borderColor = 'var(--error)';
    setTimeout(() => { studyInputEl.style.borderColor = ''; }, 2000);
    return;
  }

  hideStatus();
  setLoading(true);

  const labelMap = {
    summary: 'Summary', flashcards: 'Flashcards',
    quiz: 'Quiz', studyplan: 'Study Plan',
    keypoints: 'Key Points', mindmap: 'Mind Map Outline'
  };
  outputLabel.textContent = labelMap[outputType] || 'Study Material';

  try {
    const prompt = buildPrompt(topic, outputType, difficulty, language);
    const rawText = await callWatsonX({ apiKey, projectId, modelId, prompt });
    const html    = formatOutput(rawText, outputType);
    outputContent.innerHTML = html;
  } catch (err) {
    outputContent.innerHTML = `<div class="status-msg error" style="margin:0">
      <strong>Error:</strong> ${escHtml(err.message)}<br/>
      <small style="opacity:.8">Check your API Key, Project ID, and network connectivity.</small>
    </div>`;
  } finally {
    setLoading(false);
  }
});

// ── Clear ──────────────────────────────────────────────────
clearBtn.addEventListener('click', () => {
  studyInputEl.value = '';
  outputContent.innerHTML = `<div class="empty-state">
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#c8ccd0" stroke-width="1.5"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
    <p>Your generated content will appear here.</p>
  </div>`;
  outputLabel.textContent = 'Study Material';
  hideStatus();
});

// ── Copy ───────────────────────────────────────────────────
copyBtn.addEventListener('click', () => {
  const text = outputContent.innerText || '';
  if (!text.trim() || outputContent.querySelector('.empty-state')) return;
  navigator.clipboard.writeText(text).then(() => {
    copyBtn.textContent = 'Copied!';
    setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
  });
});

// ── Download ───────────────────────────────────────────────
downloadBtn.addEventListener('click', () => {
  const text = outputContent.innerText || '';
  if (!text.trim() || outputContent.querySelector('.empty-state')) return;

  const type  = outputTypeEl.value;
  const topic = studyInputEl.value.trim().slice(0, 30).replace(/\s+/g, '_');
  const fname = `study_${type}_${topic || 'output'}.txt`;

  const blob = new Blob([text], { type: 'text/plain' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = fname; a.click();
  URL.revokeObjectURL(url);
});
