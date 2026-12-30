const REPO = "ahmeddwinyy/film-auto";
const OWNER = REPO.split("/")[0];
const NAME = REPO.split("/")[1];
const WORKFLOW = "app.yml";

const $ = (id) => document.getElementById(id);
const getPat = () => localStorage.getItem("gh_pat") || "";

function setMsg(text, kind) {
  const el = $("msg");
  el.textContent = text || "";
  el.style.color = kind === "err" ? "#ff7b72" : kind === "ok" ? "#38b26b" : "";
}

const getCf = () => ({
  account: localStorage.getItem("cf_account") || "",
  token: localStorage.getItem("cf_token") || "",
});

function refreshCfState() {
  const cf = getCf();
  if (cf.account) $("cfAccount").value = cf.account;
  if (cf.token) $("cfToken").value = cf.token;
  $("cfState").textContent = cf.account && cf.token
    ? "✔ الحساب محفوظ · ✔ التوكن محفوظ"
    : "محتاج الحساب والتوكن.";
}

function refreshPatState() {
  const pat = getPat();
  if (pat) $("pat").value = pat;
  $("patState").textContent = pat ? "✔ توكن GitHub محفوظ" : "مفيش توكن محفوظ.";
}

$("settingsBtn").onclick = () => $("settings").classList.toggle("hidden");
$("saveCf").onclick = () => {
  const account = $("cfAccount").value.trim();
  const token = $("cfToken").value.trim();
  if (account) localStorage.setItem("cf_account", account);
  if (token) localStorage.setItem("cf_token", token);
  $("cfAccount").value = "";
  $("cfToken").value = "";
  refreshCfState();
loadSaved();
  setMsg("إعدادات Cloudflare اتحفظت.", "ok");
};
$("savePat").onclick = () => {
  const v = $("pat").value.trim();
  if (v) localStorage.setItem("gh_pat", v);
  refreshPatState();
  setMsg(v ? "✔ توكن GitHub اتحفظ." : "✖ خانة التوكن فاضية.", v ? "ok" : "err");
};

async function gh(path, options = {}) {
  const pat = getPat();
  if (!pat) throw new Error("محتاج تحط GitHub token في الإعدادات الأول.");
  const res = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${pat}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    if (res.status === 404) {
      throw new Error(
        `التوكن مش شايف الريبو ${REPO}. افتح التوكن وفعّل Only select repositories واختار film-auto، ` +
        "وتأكد إن الصلاحيات: Contents = Read and write، Actions = Read and write، Releases = Read and write."
      );
    }
    if (res.status === 401) throw new Error("التوكن غلط أو منتهي. اعمله واحد جديد وحطه في الإعدادات.");
    if (res.status === 403) throw new Error("التوكن مش عنده صلاحية كفاية للعملية دي. راجع صلاحياته.");
    throw new Error(`GitHub ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.status === 204 ? {} : res.json();
}

function slugNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `film-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

async function start() {
  const script = $("script").value.trim();
  if (script.length < 100) return setMsg("السكريبت قصير جدًا.", "err");
  $("startBtn").disabled = true;
  setMsg("بنرفع السكريبت...");
  try {
    await checkRepo();
    const slug = slugNow();
    const path = `films/inbox/${slug}.md`;
    let sha;
    try {
      const existing = await gh(`/repos/${REPO}/contents/${path}`);
      sha = existing.sha;
    } catch (_) { /* new file */ }
    await gh(`/repos/${REPO}/contents/${path}`, {
      method: "PUT",
      body: JSON.stringify({
        message: `script: ${slug}`,
        content: btoa(unescape(encodeURIComponent(script + "\n"))),
        ...(sha ? { sha } : {}),
      }),
    });
    setMsg("بنشغّل الإنتاج...");
    const cf = getCf();
    if (!cf.account || !cf.token) {
      throw new Error("محتاج تحط CF_ACCOUNT_ID و CF_API_TOKEN في الإعدادات الأول.");
    }
    await gh(`/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: "POST",
      body: JSON.stringify({
        ref: "main",
        inputs: { slug, cf_account_id: cf.account, cf_api_token: cf.token },
      }),
    });
    setMsg(`اتشغّل: ${slug}. الفيلم بياخد أيام حسب رصيد الصور المجاني.`, "ok");
    $("script").value = "";
    setTimeout(renderCurrent, 4000);
  } catch (err) {
    setMsg(err.message, "err");
  } finally {
    $("startBtn").disabled = false;
  }
}
$("startBtn").onclick = start;

const STAGE_AR = {
  script: "قراءة السكريبت", intake: "التحقق", prompts: "البرومبتات", images: "توليد الصور",
  qa: "مراجعة الكوادر", frames: "إعادة توليد كوادر", audio: "توليد الصوت", voice: "فحص الصوت",
  upscale: "تكبير الكوادر", build: "المونتاج", meta: "الميتاداتا", release: "رفع الفيلم",
  ready: "جاهز", idle: "مفيش شغل", unknown: "مرحلة غير معروفة",
};

const STATE_AR = {
  queued: "في الانتظار", in_progress: "شغال", waiting: "مستني",
  running: "شغال", quota: "واقف — رصيد الصور خلص", retry: "مستني كوادر",
  failed: "فشل", ready: "جاهز", success: "خلص", cancelled: "اتلغى", idle: "مفيش شغل",
};

function agoText(iso) {
  const t = Date.parse(iso || "");
  if (isNaN(t)) return "";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "آخر تحديث: دلوقتي";
  if (m < 60) return `آخر تحديث: من ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `آخر تحديث: من ${h} ساعة`;
  return `آخر تحديث: من ${Math.round(h / 24)} يوم`;
}

async function rawGet(path) {
  const pat = getPat();
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { Authorization: `Bearer ${pat}`, Accept: "application/vnd.github.raw" },
  });
  return res;
}

async function latestRun() {
  const res = await rawGet(`/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=1`);
  if (!res.ok) throw new Error(`جيت هوب رجّع ${res.status}`);
  const data = await res.json();
  return (data.workflow_runs || [])[0] || null;
}

async function readStatus() {
  const res = await rawGet(`/repos/${REPO}/contents/docs/status.json?t=${Date.now()}`);
  if (res.status === 404) return { missing: true };
  if (!res.ok) throw new Error(`status.json رجّع ${res.status}`);
  const text = await res.text();
  return { data: JSON.parse(text) };
}

function row(label, value) {
  return value === "" || value === null || value === undefined ? "" : `<li><span>${label}</span><strong>${value}</strong></li>`;
}

async function renderCurrent() {
  const cur = $("current"), bar = $("bar"), line = $("stageLine");
  const meta = $("currentMeta"), errEl = $("currentError"), up = $("updatedLine");
  meta.innerHTML = ""; errEl.textContent = ""; up.textContent = "";

  if (!getPat()) {
    cur.textContent = "مش عارف — مفيش توكن.";
    bar.style.width = "0%";
    line.textContent = "حط التوكن في الإعدادات عشان الحالة تظهر.";
    return;
  }

  let run = null, st = null;
  const problems = [];
  try { run = await latestRun(); } catch (e) { problems.push("الرن: " + e.message); }
  try {
    const r = await readStatus();
    if (r.missing) problems.push("ملف الحالة مش موجود في الريبو");
    else st = r.data;
  } catch (e) { problems.push("الحالة: " + e.message); }

  if (!run && !st) {
    cur.textContent = "مش عارف — مقدرتش أقرا الحالة من جيت هوب";
    line.textContent = problems.join(" · ");
    return;
  }

  const runLive = run && (run.status === "in_progress" || run.status === "queued");
  const runFailed = run && run.status === "completed" && run.conclusion === "failure";
  let stateWord = "";
  if (runLive) stateWord = STATE_AR[run.status] || run.status;
  else if (runFailed) stateWord = "فشل";
  else if (st && st.state) stateWord = STATE_AR[st.state] || st.state;
  else if (run) stateWord = STATE_AR[run.conclusion] || run.conclusion || run.status;
  else stateWord = "مفيش رن";

  const filmName = (st && st.film) || (run ? `رن #${run.run_number}` : "");
  cur.innerHTML = `<strong>${filmName || "بدون اسم"}</strong> — ${stateWord}`;

  const stageWord = (st && (st.stage_ar || STAGE_AR[st.stage] || st.stage)) || "";
  if (runLive && st && st.stage === "images") line.textContent = stageWord;
  else if (stageWord) line.textContent = stageWord;
  else if (runLive) line.textContent = "بيبدأ...";
  else if (runFailed) line.textContent = "الران اللي فات فشل";
  else line.textContent = "";

  const done = st ? (st.images_done || 0) : 0;
  const total = st ? (st.images_total || 0) : 0;
  bar.style.width = total ? Math.round((done / total) * 100) + "%" : "0%";
  bar.className = "fill" + (st && st.state === "ready" ? " ok" : st && (st.state === "quota" || st.state === "retry") ? " warn" : "");

  const rows = [
    row("صور", total ? `${done} / ${total}` : ""),
    row("فاضل صور", st && st.images_left ? String(st.images_left) : ""),
    row("رصيد النهاردة", st && st.images_left_today !== undefined ? `${st.images_left_today} صورة` : ""),
    row("أيام متوقعة", st && st.days_left ? `${st.days_left} يوم` : ""),
    row("الرن", run ? `#${run.run_number} · ${STATE_AR[run.conclusion] || run.status}` : ""),
  ].join("");
  meta.innerHTML = rows;

  if (st && st.error) errEl.textContent = "آخر خطأ: " + st.error;
  else if (runFailed && !(st && st.state === "failed")) errEl.textContent = "الران فشل ومفيش سبب مسجل — شوف لوج الرن.";

  const parts = [];
  if (st && st.updated) parts.push(agoText(st.updated));
  if (run && run.created_at) parts.push("الران اشتغل: " + agoText(run.created_at).replace("آخر تحديث: ", ""));
  if (problems.length) parts.push(problems.join(" · "));
  up.textContent = parts.join(" · ");
}

async function checkRepo() {
  await gh(`/repos/${REPO}`); // throws the Arabic message above when the token cannot see it
}

async function runSaved(slug, button) {
  const cf = getCf();
  if (!cf.account || !cf.token) return setMsg("محتاج تحط مفاتيح Cloudflare في الإعدادات.", "err");
  button.disabled = true;
  setMsg(`بنشغّل ${slug}...`);
  try {
    await checkRepo();
    await gh(`/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: "main", inputs: { slug, cf_account_id: cf.account, cf_api_token: cf.token } }),
    });
    setMsg(`اتشغّل ${slug}.`, "ok");
    setTimeout(renderCurrent, 4000);
  } catch (err) {
    setMsg(err.message, "err");
  } finally {
    button.disabled = false;
  }
}

async function loadSaved() {
  const list = $("saved");
  if (!getPat()) { list.innerHTML = '<li class="hint">حط التوكن عشان تشوف الأفلام المحفوظة.</li>'; return; }
  try {
    const items = await gh(`/repos/${REPO}/contents/films`);
    const films = items.filter((i) => i.type === "dir");
    if (!films.length) { list.innerHTML = '<li class="hint">مفيش أفلام محفوظة.</li>'; return; }
    list.innerHTML = "";
    for (const f of films) {
      let hasScript = false;
      try {
        await gh(`/repos/${REPO}/contents/films/${f.name}/script.md`);
        hasScript = true;
      } catch (_) { hasScript = false; }
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = f.name;
      li.appendChild(label);
      if (hasScript) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ghost";
        btn.textContent = "شغّل";
        btn.onclick = () => runSaved(f.name, btn);
        li.appendChild(btn);
      } else {
        const span = document.createElement("small");
        span.className = "hint";
        span.textContent = "مفيش سكريبت";
        li.appendChild(span);
      }
      list.appendChild(li);
    }
  } catch (err) {
    list.innerHTML = `<li class="hint">${err.message}</li>`;
  }
}

async function loadFilms() {
  const list = $("films");
  if (!getPat()) { list.innerHTML = '<li class="hint">حط التوكن عشان تشوف الأفلام الجاهزة.</li>'; return; }
  try {
    const releases = await gh(`/repos/${REPO}/releases?per_page=20`);
    if (!releases.length) { list.innerHTML = '<li class="hint">مفيش أفلام جاهزة لسه.</li>'; return; }
    list.innerHTML = releases.map((r) => {
      const video = (r.assets || []).find((a) => a.name.endsWith(".mp4"));
      const when = new Date(r.published_at).toLocaleDateString("ar-EG");
      return `<li><span>${r.name || r.tag_name}<br><small class="hint">${when}${
        video ? " · " + Math.round(video.size / 1048576) + " م.ب" : ""}</small></span>
        ${video ? `<a href="${video.browser_download_url}" target="_blank" rel="noopener">تحميل</a>` : ""}</li>`;
    }).join("");
  } catch (err) {
    list.innerHTML = `<li class="hint">${err.message}</li>`;
  }
}

refreshPatState();
refreshCfState();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
renderCurrent();
loadFilms();
setInterval(renderCurrent, 30000);
setInterval(loadFilms, 60000);
