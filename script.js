let startTime = null;
let timerInterval = null;

const startBtn = document.getElementById("start");
const stopBtn = document.getElementById("stop");
const taskSelect = document.getElementById("task-select");
const doctypeSelect = document.getElementById("doctype-select");

startBtn.addEventListener("click", () => {
  if (!taskSelect.value || !doctypeSelect.value || taskSelect.value === "Task") {
    alert("Please select a valid task and doctype.");
    return;
  }

  startTime = new Date();
  localStorage.setItem("currentTask", JSON.stringify({
    task: taskSelect.value,
    doctype: doctypeSelect.value,
    startTime: startTime.toISOString(),
  }));

  alert("Task started at: " + startTime.toLocaleTimeString());
});

stopBtn.addEventListener("click", () => {
  const currentTask = JSON.parse(localStorage.getItem("currentTask"));
  if (!currentTask) {
    alert("No task started.");
    return;
  }

  const endTime = new Date();
  const start = new Date(currentTask.startTime);
  const durationMs = endTime - start;

  const log = {
    task: currentTask.task,
    doctype: currentTask.doctype,
    startTime: start.toISOString(),
    endTime: endTime.toISOString(),
    duration: msToHrMin(durationMs),
    date: start.toDateString()
  };

  saveLog(log);
  localStorage.removeItem("currentTask");

  alert(`Task "${log.task}" completed in ${log.duration}`);
  renderLogs();
});

// Utility to convert ms to readable format
function msToHrMin(ms) {
  const totalMins = Math.floor(ms / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hrs}:${mins.toString().padStart(2, "0")}hr`;
}

function saveLog(log) {
  const logs = JSON.parse(localStorage.getItem("taskLogs")) || [];
  logs.push(log);
  localStorage.setItem("taskLogs", JSON.stringify(logs));
}

function renderLogs() {
  const logs = JSON.parse(localStorage.getItem("taskLogs")) || [];
  const sections = {
    today: document.querySelectorAll(".log-section")[0].querySelector(".card-row"),
    yesterday: document.querySelectorAll(".log-section")[1].querySelector(".card-row"),
    other: document.querySelectorAll(".log-section")[2].querySelector(".card-row"),
  };

  // Clear existing cards
  Object.values(sections).forEach(section => section.innerHTML = "");

  const todayDate = new Date().toDateString();
  const yesterdayDate = new Date(Date.now() - 86400000).toDateString();

  logs.reverse().forEach(log => {
    const card = createCard(log);

    if (log.date === todayDate) {
      sections.today.appendChild(card);
    } else if (log.date === yesterdayDate) {
      sections.yesterday.appendChild(card);
    } else {
      sections.other.appendChild(card);
    }
  });
}

function createCard(log) {
  const div = document.createElement("div");
  div.className = "card";
  div.innerHTML = `
    <h3>${log.task}</h3>
    <p>${log.doctype}</p>
    <p>Time Started: ${formatTime(log.startTime)}</p>
    <p>Time Ended: ${formatTime(log.endTime)}</p>
    <p>Completion Time: ${log.duration}</p>
  `;
  return div;
}

function formatTime(iso) {
  const date = new Date(iso);
  const hrs = date.getHours();
  const mins = date.getMinutes().toString().padStart(2, "0");
  return `${hrs}:${mins}hr`;
}

// Render on page load
document.addEventListener("DOMContentLoaded", renderLogs);
