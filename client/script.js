// client/script.js

const CONFIG = {
  // Use 127.0.0.1 so it matches Live Server host
  API_BASE_URL: "http://127.0.0.1:8080/M01028026",
};

const domCache = {};
function $(id) {
  return domCache[id] || (domCache[id] = document.getElementById(id));
}

function showFeedback(el, msg, isError = true) {
  if (!el) {
    console.log(msg);
    return;
  }
  el.textContent = msg;
  el.classList.toggle("text-danger", isError);
  el.classList.toggle("text-success", !isError);
  setTimeout(() => (el.textContent = ""), 4000);
}

function showGlobal(msg, isError = false) {
  const el = $("global-feedback");
  if (!el) {
    console.log(msg);
    return;
  }

  el.textContent = msg;
  el.className = isError ? "alert alert-danger" : "alert alert-success";

  setTimeout(() => {
    el.textContent = "";
    el.className = "";
  }, 4000);
}

function escapeHtml(s) {
  if (s === undefined || s === null) return "";
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/* -------------------- UI State -------------------- */
let currentFollowingSet = new Set();

function showLoggedInState() {
  $("btn-login").classList.add("d-none");
  $("btn-register").classList.add("d-none");
  $("btn-logout").classList.remove("d-none");
}

function showLoggedOutState() {
  $("btn-login").classList.remove("d-none");
  $("btn-register").classList.remove("d-none");
  $("btn-logout").classList.add("d-none");
}

/* -------------------- API Helper -------------------- */
async function apiFetch(path, opts = {}) {
  const url = `${CONFIG.API_BASE_URL}${path}`;

  const fetchOpts = {
    credentials: "include",
    headers: {},
    ...opts,
  };

  if (
    fetchOpts.body &&
    typeof fetchOpts.body === "object" &&
    !(fetchOpts.body instanceof FormData)
  ) {
    if (!fetchOpts.headers["Content-Type"]) {
      fetchOpts.headers["Content-Type"] = "application/json";
    }
    fetchOpts.body = JSON.stringify(fetchOpts.body);
  }

  try {
    const res = await fetch(url, fetchOpts);
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    console.error("API Fetch Error:", err);
    const message = err.message.includes("Failed to fetch")
      ? "Cannot connect to the server. Is it running?"
      : "An unexpected error occurred.";
    return { ok: false, status: 0, data: { success: false, message } };
  }
}

/* -------------------- Register -------------------- */
async function registerUser(e) {
  e.preventDefault();

  const feedback = $("reg-feedback");

  const password = $("reg-password").value;
  const confirmPassword = $("reg-confirm").value;

  if (password !== confirmPassword) {
    return showFeedback(feedback, "Passwords do not match");
  }

  const payload = {
    name: $("reg-name").value.trim(),
    email: $("reg-email").value.trim(),
    university: $("reg-university").value.trim(),
    studentId: $("reg-id").value.trim(),
    password,
  };

  const { data } = await apiFetch("/users", {
    method: "POST",
    body: payload,
  });

  if (data.success) {
    showFeedback(feedback, "Registered successfully", false);
    const modal = bootstrap.Modal.getInstance(
      document.getElementById("registerModal")
    );
    setTimeout(() => modal?.hide(), 700);
    $("register-form").reset();
  } else {
    showFeedback(feedback, data.message || "Registration failed");
  }
}

/* -------------------- Login -------------------- */
async function loginUser(e) {
  e.preventDefault();
  const feedback = $("login-feedback");

  const payload = {
    email: $("login-email").value.trim(),
    studentId: $("login-id").value.trim(), // optional
    password: $("login-password").value,
  };

  const { data } = await apiFetch("/login", {
    method: "POST",
    body: payload,
  });

  if (data.success) {
    showLoggedInState();
    const modal = bootstrap.Modal.getInstance(
      document.getElementById("loginModal")
    );
    setTimeout(() => modal?.hide(), 400);
    $("login-form").reset();
    await loadFollowings();
    getFeed();
  } else {
    showFeedback(feedback, data.message || "Login failed");
  }
}

/* -------------------- Check Login (page load) ---------------------*/
async function checkLogin() {
  const { data } = await apiFetch("/login", { method: "GET" });

  if (data.loggedIn) {
    showLoggedInState();
    await loadFollowings();
    return true;
  } else {
    showLoggedOutState();
    return false;
  }
}

/* -------------------- Logout -------------------- */
async function logout() {
  await apiFetch("/login", { method: "DELETE" });
  showLoggedOutState();
  currentFollowingSet = new Set();
  $("feed").innerHTML =
    '<p class="text-muted">Logged out — feed hidden.</p>';
}

/* -------------------- Follow actions -------------------- */
async function followAction(userId, follow) {
  const { data } = await apiFetch("/follow", {
    method: follow ? "POST" : "DELETE",
    body: { userId },
  });

  showGlobal(
    data.message || (follow ? "Follow action" : "Unfollow action"),
    !data.success
  );

  if (data.success) {
    if (follow) currentFollowingSet.add(userId);
    else currentFollowingSet.delete(userId);

    await loadFollowings();
    await getFeed();
  }
}

/* -------------------- Load followings -------------------- */
async function loadFollowings() {
  const { data } = await apiFetch("/followings", { method: "GET" });
  if (data.success) {
    currentFollowingSet = new Set(data.following || []);
  } else {
    currentFollowingSet = new Set();
  }
}

/* -------------------- Posting Content -------------------- */
async function postContent(e) {
  e.preventDefault();

  const title = $("post-title").value.trim();
  const description = $("post-desc").value.trim();

  if (!title || !description) {
    return showGlobal("Title and description required", true);
  }

  let imageUrl = null;
  const f = $("post-image");

  if (f && f.files?.length > 0) {
    const fd = new FormData();
    fd.append("file", f.files[0]);

    const upload = await apiFetch("/upload", {
      method: "POST",
      body: fd,
    });

    if (!upload.data.success) {
      return showGlobal(upload.data.message || "Upload error", true);
    }

    imageUrl = upload.data.url;
  }

  const res = await apiFetch("/contents", {
    method: "POST",
    body: { title, description, imageUrl },
  });

  if (res.data.success) {
    $("post-form").reset();
    getFeed();
    showGlobal("Post created!", false);
  } else {
    showGlobal(res.data.message || "Failed to post", true);
  }
}

/* -------------------- Feed -------------------- */
function renderFeed(items) {
  const feed = $("feed");

  if (!items || !items.length) {
    feed.innerHTML =
      '<p class="text-muted">No feed items yet. Follow users and create posts.</p>';
    return;
  }

  feed.innerHTML = "";

  items.forEach((p) => {
    const card = document.createElement("div");
    card.className = "card mb-3";

    card.innerHTML = `
      <div class="card-body"> 
        <h5 class="card-title">${escapeHtml(p.title)}</h5>
        <h6 class="card-subtitle text-muted mb-2">
          By ${escapeHtml(p.author?.name || "Anonymous")} • ${new Date(
            p.posted
          ).toLocaleString()}
        </h6>
        ${
          p.imageUrl
            ? `<img src="${escapeHtml(
                p.imageUrl
              )}" class="img-fluid mb-2" alt="Post image">`
            : ""
        }
        <p class="card-text">${escapeHtml(p.description)}</p>
      </div>
    `;
    feed.appendChild(card);
  });
}

async function getFeed() {
  const { data } = await apiFetch("/feed", { method: "GET" });

  if (data.success) {
    renderFeed(data.feed);
  } else {
    $("feed").innerHTML = `<p class="text-muted">${
      data.message || "Please log in to see your feed."
    }</p>`;
  }
}

/* -------------------- Search Users -------------------- */
async function searchUsers() {
  const q = $("search-users").value.trim();
  if (!q) return showGlobal("Enter search term", true);

  const { data } = await apiFetch(
    `/users?q=${encodeURIComponent(q)}`,
    { method: "GET" }
  );

  if (data.success) renderUserResults(data.results || []);
  else showGlobal(data.message || "User search failed", true);
}

function renderUserResults(results) {
  const feed = $("feed");
  feed.innerHTML = `<h5>Search Users</h5>`;

  if (!results.length) {
    feed.innerHTML += `<p class="text-muted">No users found.</p>`;
    return;
  }

  results.forEach((u) => {
    const userId = String(u._id);
    const isFollowing = currentFollowingSet.has(userId);

    const div = document.createElement("div");
    div.className = "d-flex align-items-center mb-2";

    div.innerHTML = `
      <div class="flex-grow-1">
        <strong>${escapeHtml(u.name)}</strong><br>
        <small class="text-muted">${escapeHtml(
          u.email
        )} — ${escapeHtml(u.university)}</small>
      </div>
      <div>
        <button
          class="btn btn-sm ${
            isFollowing ? "btn-outline-danger btn-unfollow" : "btn-outline-primary btn-follow"
          }"
          data-id="${userId}">
          ${isFollowing ? "Unfollow" : "Follow"}
        </button>
      </div>
    `;

    feed.appendChild(div);
  });

  document.querySelectorAll(".btn-follow").forEach((b) =>
    b.addEventListener("click", () => followAction(b.dataset.id, true))
  );

  document.querySelectorAll(".btn-unfollow").forEach((b) =>
    b.addEventListener("click", () => followAction(b.dataset.id, false))
  );
}

/* -------------------- Search Posts -------------------- */
async function searchContents() {
  const q = $("search-contents").value.trim();
  if (!q) return showGlobal("Enter search term", true);

  const { data } = await apiFetch(
    `/contents?q=${encodeURIComponent(q)}`,
    { method: "GET" }
  );

  if (data.success) renderContentsResults(data.results || []);
  else showGlobal(data.message || "Content search failed", true);
}

function renderContentsResults(results) {
  const feed = $("feed");
  feed.innerHTML = `<h5>Search Contents</h5>`;

  if (!results.length) {
    feed.innerHTML += `<p class="text-muted">No contents found.</p>`;
    return;
  }

  results.forEach((p) => {
    const div = document.createElement("div");
    div.className = "card mb-2";

    div.innerHTML = `
      <div class="card-body">
        <h5 class="card-title">${escapeHtml(p.title)}</h5>
        <h6 class="card-subtitle text-muted mb-2">By ${escapeHtml(
          p.author?.name || "Anonymous"
        )}</h6>
        <p class="card-text">${escapeHtml(p.description)}</p>
      </div>
    `;

    feed.appendChild(div);
  });
}

/* -------------------- Init -------------------- */
document.addEventListener("DOMContentLoaded", () => {
  $("register-form")?.addEventListener("submit", registerUser);
  $("login-form")?.addEventListener("submit", loginUser);
  $("post-form")?.addEventListener("submit", postContent);
  $("btn-search-users")?.addEventListener("click", searchUsers);
  $("btn-search-contents")?.addEventListener("click", searchContents);
  $("btn-refresh")?.addEventListener("click", getFeed);
  $("btn-logout")?.addEventListener("click", logout);

  checkLogin().then((logged) => logged && getFeed());
});
