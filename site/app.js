(() => {
  const STORAGE = {
    endpoint: "workable-tap-endpoint",
    key: "workable-tap-key",
    count: "workable-tap-count",
    lastId: "workable-tap-last-id",
    lastUrl: "workable-tap-last-url",
  };
  const DEFAULT_ENDPOINT = "https://workable-tap-writer.touxeeh.workers.dev";
  const MIN_KEY_LENGTH = 32;

  const tapButton = document.querySelector("#tapButton");
  const tapHint = document.querySelector("#tapHint");
  const connectionDetails = document.querySelector("#connectionDetails");
  const connectionLabel = document.querySelector("#connectionLabel");
  const eyebrow = document.querySelector(".eyebrow");
  const workerUrlInput = document.querySelector("#workerUrl");
  const buttonKeyInput = document.querySelector("#buttonKey");
  const connectForm = document.querySelector("#connectForm");
  const connectionFeedback = document.querySelector("#connectionFeedback");
  const forgetButton = document.querySelector("#forgetConnection");
  const tapCount = document.querySelector("#tapCount");
  const latestMark = document.querySelector("#latestMark");
  const liveStatus = document.querySelector("#liveStatus");
  const installButton = document.querySelector("#installButton");
  let installPrompt = null;
  let busy = false;

  function read(key) {
    try { return localStorage.getItem(key) || ""; } catch { return ""; }
  }

  function write(key, value) {
    try { localStorage.setItem(key, value); } catch { /* The page still works if storage is unavailable. */ }
  }

  function remove(key) {
    try { localStorage.removeItem(key); } catch { /* Nothing else is required. */ }
  }

  function currentConnection() {
    return { endpoint: read(STORAGE.endpoint), key: read(STORAGE.key) };
  }

  function updateReceipt() {
    tapCount.textContent = Number.parseInt(read(STORAGE.count), 10) || 0;
    const id = read(STORAGE.lastId);
    const url = read(STORAGE.lastUrl);
    latestMark.replaceChildren();
    if (!id) {
      latestMark.textContent = "Nothing yet";
      return;
    }
    latestMark.append(document.createTextNode(`${id.slice(0, 8)} · `));
    if (url) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "open commit";
      latestMark.append(link);
    } else {
      latestMark.append(document.createTextNode("saved"));
    }
  }

  function updateConnectionState() {
    const { endpoint, key } = currentConnection();
    const ready = Boolean(endpoint && key.length >= MIN_KEY_LENGTH);
    tapButton.disabled = !ready || busy;
    forgetButton.hidden = !endpoint && !key;
    connectionLabel.textContent = ready ? "READY" : "NEEDS SETUP";
    eyebrow.classList.toggle("is-ready", ready);
    tapHint.textContent = ready
      ? "Ready when you are. Each press creates a new public commit."
      : "Connect the private writer below to turn on the button.";
    return ready;
  }

  function setFeedback(message, isError = false, invalidField = null) {
    connectionFeedback.textContent = message;
    connectionFeedback.classList.toggle("is-error", isError);
    for (const field of [workerUrlInput, buttonKeyInput]) {
      if (isError && field === invalidField) field.setAttribute("aria-invalid", "true");
      else field.removeAttribute("aria-invalid");
    }
  }

  function normalizeEndpoint(value) {
    let url;
    try { url = new URL(value.trim()); } catch { throw new Error("Enter the Worker address from its deployment output."); }
    if (url.protocol !== "https:") throw new Error("The Worker address must start with https://.");
    if (url.pathname !== "/" && url.pathname !== "") throw new Error("Paste the Worker base address, without a path such as /tap.");
    if (url.search || url.hash || url.username || url.password) throw new Error("Enter only the Worker address, without extra URL parts.");
    return url.origin;
  }

  function loadSettings() {
    workerUrlInput.value = read(STORAGE.endpoint) || DEFAULT_ENDPOINT;
    buttonKeyInput.value = read(STORAGE.key);
    const hasConnection = Boolean(read(STORAGE.endpoint) && read(STORAGE.key));
    connectionDetails.open = !hasConnection;
    updateConnectionState();
    updateReceipt();
  }

  connectForm.addEventListener("submit", (event) => {
    event.preventDefault();
    setFeedback("");
    let endpoint;
    try {
      endpoint = normalizeEndpoint(workerUrlInput.value);
    } catch (error) {
      setFeedback(error.message, true, workerUrlInput);
      return;
    }

    const key = buttonKeyInput.value.trim();
    if (key.length < MIN_KEY_LENGTH) {
      setFeedback(`Use a private key with at least ${MIN_KEY_LENGTH} characters.`, true, buttonKeyInput);
      return;
    }

    try {
      write(STORAGE.endpoint, endpoint);
      write(STORAGE.key, key);
      workerUrlInput.value = endpoint;
      buttonKeyInput.value = key;
      connectionDetails.open = false;
      setFeedback("Saved on this phone. The key is not part of the GitHub page source.");
      liveStatus.textContent = "Phone connection saved. The tap button is ready.";
      updateConnectionState();
    } catch (error) {
      setFeedback(error.message, true);
    }
  });

  forgetButton.addEventListener("click", () => {
    remove(STORAGE.endpoint);
    remove(STORAGE.key);
    workerUrlInput.value = DEFAULT_ENDPOINT;
    buttonKeyInput.value = "";
    connectionDetails.open = true;
    setFeedback("Connection forgotten on this phone.");
    liveStatus.textContent = "The phone connection has been forgotten.";
    updateConnectionState();
  });

  tapButton.addEventListener("click", async () => {
    if (busy || !updateConnectionState()) return;
    busy = true;
    tapButton.setAttribute("aria-busy", "true");
    tapHint.textContent = "Sending your mark to GitHub…";
    liveStatus.textContent = "Sending a new mark to GitHub.";
    const { endpoint, key } = currentConnection();
    let resultHint = "";

    try {
      const response = await fetch(`${endpoint}/tap`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Button-Key": key },
        body: "{}",
        cache: "no-store",
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) {
        if (response.status === 401) throw new Error("The private tap key does not match the Worker secret.");
        if (response.status === 403) throw new Error("This page is not allowed by the Worker. Check its allowed origin.");
        if (response.status === 502) throw new Error("GitHub could not save the mark. Check the token and try again.");
        throw new Error(result.error || "The mark could not be saved. Check your connection and try again.");
      }

      const count = (Number.parseInt(read(STORAGE.count), 10) || 0) + 1;
      write(STORAGE.count, String(count));
      write(STORAGE.lastId, result.id || "");
      write(STORAGE.lastUrl, result.commitUrl || "");
      updateReceipt();
      resultHint = "Mark saved. Another tap will make a new one.";
      liveStatus.textContent = `Mark ${result.id || ""} saved to the Workable GitHub repository.`;
    } catch (error) {
      const message = error instanceof TypeError
        ? "Could not reach the Worker. Check the address, internet connection, and allowed origin."
        : error.message;
      resultHint = message;
      liveStatus.textContent = message;
    } finally {
      busy = false;
      tapButton.removeAttribute("aria-busy");
      updateConnectionState();
      if (resultHint) tapHint.textContent = resultHint;
    }
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });

  installButton.addEventListener("click", async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installButton.hidden = true;
  });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }

  loadSettings();
})();

