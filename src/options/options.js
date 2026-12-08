// Lists every feature with a checkbox, in the section it names, and saves
// changes. Also saves the GitHub token, in local storage so it is not synced.

(async () => {
  const status = document.getElementById("status");
  const enabled = await Tweaks.loadEnabled();

  for (const feature of Tweaks.features) {
    const li = document.createElement("li");
    const id = `feature-${feature.id}`;

    const box = document.createElement("input");
    box.type = "checkbox";
    box.id = id;
    box.checked = enabled[feature.id];
    box.addEventListener("change", save);

    const label = document.createElement("label");
    label.htmlFor = id;
    const name = document.createElement("strong");
    name.textContent = feature.name;
    const desc = document.createElement("span");
    desc.textContent = feature.description;
    label.append(name, desc);

    li.append(box, label);
    listFor(feature).append(li);
  }

  // The list for the feature's section, or "Other" if there is none.
  function listFor(feature) {
    const list = feature.section && document.querySelector(`ul[data-section="${CSS.escape(feature.section)}"]`);
    if (list) return list;
    const other = document.getElementById("other");
    other.hidden = false;
    return other.querySelector("ul");
  }

  async function save() {
    const features = {};
    for (const f of Tweaks.features) {
      features[f.id] = document.getElementById(`feature-${f.id}`).checked;
    }
    await chrome.storage.sync.set({ features });
    status.textContent = "Saved. Reload the page to apply.";
  }

  const form = document.getElementById("token-form");
  const tokenInput = document.getElementById("token");
  const tokenStatus = document.getElementById("token-status");
  const { githubToken } = await chrome.storage.local.get("githubToken");
  if (githubToken) tokenStatus.textContent = "A token is saved.";
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const token = tokenInput.value.trim();
    await chrome.storage.local.set({ githubToken: token });
    tokenInput.value = "";
    tokenStatus.textContent = token ? "Token saved." : "Token removed.";
  });
})();
