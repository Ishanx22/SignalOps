const $ = (id) => document.getElementById(id);

let apiKey = "";
let publicMode = true;
let timer = null;
let generation = 0;

function setText(id, value) {
  $(id).textContent = value ?? "—";
}

function formatLatency(value) {
  return value == null
    ? "—"
    : `${Number(value).toFixed(2)} ms`;
}

function render(data) {
  const e = data.events;

  setText("total", e.total);
  setText("completed", e.completed);
  setText("dead-letter", e.dead_letter);
  setText("pending", e.pending);
  setText("queued", e.queued);
  setText("processing", e.processing);
  setText("failed", e.failed);

  setText(
    "success-rate",
    e.successRate == null
      ? "—"
      : `${e.successRate}%`
  );

  const total = e.total || 1;

  $("success-bar").style.width =
    `${e.completed / total * 100}%`;

  $("failure-bar").style.width =
    `${e.dead_letter / total * 100}%`;

  setText(
    "distribution",
    `${e.completed} completed · ${e.dead_letter} dead letters`
  );

  for (const name of ["postgres", "redis"]) {
    const status = data.infrastructure[name];

    setText(name, status);

    $(name).className =
      status === "connected" ? "green" : "red";
  }

  setText(
    "average",
    formatLatency(data.latency.average_ms)
  );

  setText(
    "p95",
    formatLatency(data.latency.p95_ms)
  );

  setText(
    "outbox",
    data.backlog.unpublished_events
  );

  setText(
    "dlq-outbox",
    data.backlog.unpublished_dead_letters
  );

  const tbody = $("recent-events");

  tbody.replaceChildren();

  if (publicMode) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.textContent = "Individual event records are restricted to authenticated users.";
    row.appendChild(cell);
    tbody.appendChild(row);
  }

  for (const event of data.recentEvents) {
    const row = document.createElement("tr");

    const values = [
      event.id.slice(0, 8),
      event.event_type,
      event.source,
      event.status,
      event.attempts,
      new Date(event.created_at).toLocaleString()
    ];

    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    }

    row.children[3].className =
      event.status === "completed"
        ? "green"
        : event.status === "dead_letter"
          ? "red"
          : "";

    tbody.appendChild(row);
  }

  setText(
    "updated",
    `Last updated: ${new Date(data.timestamp).toLocaleTimeString()}`
  );
}

async function refresh(currentGeneration) {
  if ((!apiKey && !publicMode) || currentGeneration !== generation) {
    return;
  }

  try {
    const response = await fetch(
      publicMode ? "/metrics/public" : "/metrics", {
      headers: publicMode ? {} : {
        "x-api-key": apiKey
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

    if (currentGeneration !== generation) return;

    if (publicMode && response.status === 404) {
      publicMode = false;
      setText("connection", "Authentication required");
      setText("message", "Enter your API key to connect.");
      return;
    }

    if (response.status === 401) {
      apiKey = "";
      throw new Error("Invalid API key");
    }

    if (!response.ok) {
      throw new Error(
        `Metrics unavailable (${response.status})`
      );
    }

    const data = await response.json();

    if (currentGeneration !== generation) return;

    render(data);

    setText("connection", publicMode ? "● Public demo" : "● Live");
    $("connection").className = "green";

    setText(
      "message",
      publicMode
        ? "Read-only demo · Refreshes every 30 seconds"
        : "Connected · Automatic refresh enabled"
    );

  } catch (error) {
    if (currentGeneration !== generation) return;

    setText("connection", "● Disconnected");
    $("connection").className = "red";

    setText(
      "message",
      `${error.message}. Displayed data may be stale.`
    );

  } finally {
    if ((apiKey || publicMode) && currentGeneration === generation) {
      timer = setTimeout(
        () => refresh(currentGeneration),
        publicMode ? 30000 : 3000
      );
    }
  }
}

$("auth-form").addEventListener("submit", (event) => {
  event.preventDefault();

  clearTimeout(timer);

  generation++;
  publicMode = false;

  apiKey = $("api-key").value.trim();

  $("api-key").value = "";

  setText("connection", "Connecting...");
  $("connection").className = "indicator";

  refresh(generation);
});

refresh(generation);
