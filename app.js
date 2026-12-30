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
    setTimeout(poll, 4000);
  } catch (err) {
    setMsg(err.message, "err");
  } finally {
    $("startBtn").disabled = false;
  }
}
$("startBtn").onclick = start;

const STAGE_AR = {
  script: "قراءة السكريبت", intake: "التحقق", prompts: "البرومبتات", images: "الصور",
  qa: "المراجعة", frames: "الكوادر", audio: "الصوت", voice: "فحص الصوت",
  build: "المونتاج", release: "الرفع", ready: "جاهز",
};

function renderStatus(s) {
  if (!s || !s.film) { $("current").textContent = "مفيش شغل شغال دلوقتي."; return; }
  const done = s.images_done || 0, total = s.images_total || 140;
  const pct = Math.round((done / total) * 100);
  $("current").innerHTML = `<strong>${s.film}</strong> — ${STAGE_AR[s.stage] || s.stage}`;
  $("bar").style.width = pct + "%";
  $("bar").className = "fill" + (s.state === "ready" ? " ok" : s.state === "quota" ? " warn" : "");
  const bits = [`الصور ${done}/${total}`];
  if (s.message) bits.push(s.message);
  $("stageLine").textContent = bits.join(" — ");
  if (s.download_url) {
    $("stageLine").innerHTML += ` — <a href="${s.download_url}" target="_blank" rel="noopener">تحميل الفيلم</a>`;
  }
}

async function poll() {
  if (!getPat()) return;
  try {
    // status.json lives in the private film repo; read it with the user's token.
    const res = await fetch(`https://api.github.com/repos/${REPO}/contents/docs/status.json?t=${Date.now()}`, {
      headers: { Authorization: `Bearer ${getPat()}`, Accept: "application/vnd.github.raw" },
    });
    if (res.ok) renderStatus(await res.json());
  } catch (_) { /* offline */ }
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
    setTimeout(poll, 4000);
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
poll();
loadFilms();
setInterval(poll, 10000);
setInterval(loadFilms, 60000);
