(function () {
  const loginPanel = document.getElementById("login-panel");
  const jobsPanel = document.getElementById("jobs-panel");
  const loginForm = document.getElementById("login-form");
  const loginNote = document.getElementById("login-note");
  const signOut = document.getElementById("sign-out");
  const jobList = document.getElementById("job-list");
  const summary = document.getElementById("jobs-summary");
  let jobs = [];
  let filter = "todo";

  const labels = {
    open: "Open",
    in_progress: "In progress",
    done: "Done"
  };

  boot();

  loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    loginNote.textContent = "Signing in…";
    const payload = {
      username: loginForm.elements.username.value,
      password: loginForm.elements.password.value
    };
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) {
        loginNote.textContent = data.error || "Could not sign in.";
        return;
      }
      loginForm.reset();
      loginNote.textContent = "";
      await showBoard();
    } catch (error) {
      loginNote.textContent = "The job board needs the site server running.";
    }
  });

  signOut.addEventListener("click", async function () {
    await fetch("/api/logout", { method: "POST" });
    jobs = [];
    showLogin();
  });

  document.querySelectorAll(".filter").forEach(function (button) {
    button.addEventListener("click", function () {
      filter = button.dataset.filter;
      document.querySelectorAll(".filter").forEach(function (item) {
        item.classList.toggle("is-on", item === button);
      });
      renderJobs();
    });
  });

  jobList.addEventListener("click", async function (event) {
    const button = event.target.closest("button[data-status]");
    if (!button) return;
    button.disabled = true;
    const response = await fetch("/api/jobs/" + button.dataset.id + "/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: button.dataset.status })
    });
    if (response.status === 401) {
      showLogin();
      return;
    }
    await loadJobs();
  });

  async function boot() {
    try {
      const response = await fetch("/api/session");
      const data = await response.json();
      if (data.signedIn) await showBoard();
      else showLogin();
    } catch (error) {
      showLogin();
      loginNote.textContent = "Start the site server to sign in.";
    }
  }

  function showLogin() {
    loginPanel.hidden = false;
    jobsPanel.hidden = true;
    signOut.hidden = true;
  }

  async function showBoard() {
    loginPanel.hidden = true;
    jobsPanel.hidden = false;
    signOut.hidden = false;
    await loadJobs();
  }

  async function loadJobs() {
    const response = await fetch("/api/jobs");
    if (response.status === 401) {
      showLogin();
      return;
    }
    const data = await response.json();
    jobs = data.jobs || [];
    renderJobs();
  }

  function renderJobs() {
    const visible = jobs.filter(function (job) {
      if (filter === "todo") return job.status !== "done";
      if (filter === "done") return job.status === "done";
      return true;
    });
    const waiting = jobs.filter(function (job) { return job.status !== "done"; }).length;
    summary.textContent = waiting === 1
      ? "1 job still needs work."
      : waiting + " jobs still need work.";
    if (!visible.length) {
      jobList.innerHTML = '<p class="empty-jobs">No jobs in this view. New customer orders show up here.</p>';
      return;
    }
    jobList.innerHTML = visible.map(card).join("");
  }

  function card(job) {
    const when = job.created_at ? new Date(job.created_at).toLocaleString() : "";
    const actions = [];
    if (job.status === "open") {
      actions.push(action(job.id, "in_progress", "Start job"));
    }
    if (job.status !== "done") {
      actions.push(action(job.id, "done", "Mark done"));
    } else {
      actions.push(action(job.id, "open", "Reopen"));
    }
    return (
      '<article class="job">' +
        '<div class="job-top">' +
          "<div><strong>IF-" + job.id + "</strong><span>" + escapeHtml(job.service) + " · " + escapeHtml(job.property) + "</span></div>" +
          '<span class="pill pill-' + escapeHtml(job.status) + '">' + labels[job.status] + "</span>" +
        "</div>" +
        "<h2>" + escapeHtml(job.name) + "</h2>" +
        "<p>" + escapeHtml(job.address) + ", " + escapeHtml(job.city) + ", " + escapeHtml(job.county) + "</p>" +
        '<p class="job-contact"><a href="tel:' + escapeHtml(job.phone) + '">' + escapeHtml(job.phone) + '</a> · <a href="mailto:' + escapeHtml(job.email) + '">' + escapeHtml(job.email) + "</a></p>" +
        (job.timing ? "<p>Timing: " + escapeHtml(job.timing) + "</p>" : "") +
        (job.details ? "<p>" + escapeHtml(job.details) + "</p>" : "<p>No extra notes.</p>") +
        '<p class="job-when">Placed ' + escapeHtml(when) + "</p>" +
        '<div class="job-actions">' + actions.join("") + "</div>" +
      "</article>"
    );
  }

  function action(id, status, label) {
    return '<button class="btn btn-forest btn-sm" type="button" data-id="' + id + '" data-status="' + status + '">' + label + "</button>";
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (char) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char];
    });
  }
})();
