const articleText = document.getElementById("articleText");
const documentFile = document.getElementById("documentFile");
const mainError = document.getElementById("mainError");
const analyzeButton = document.getElementById("analyzeBtn");
const imageFile = document.getElementById("imageFile");
const altButton = document.getElementById("altBtn");
const altError = document.getElementById("altError");
const toast = document.getElementById("toast");
const accessibilityPreferenceKey = "vani-accessibility-preferences";
const accessibilityDefaults = {
  dyslexia: false,
  highContrast: false,
  largeText: false,
  colorblind: false,
  fontSize: 16,
  letterSpacing: 0.02,
  wordSpacing: 0.1,
  lineHeight: 1.8
};
let accessibilityPreferences = { ...accessibilityDefaults };
let toastTimeout;
let recognition;
let speechRequestId = 0;
let renderedTranslationLanguage = null;
let hasGeneratedTranslation = false;
let browserVoices = [];
let activeAudio = null;
let activeAudioUrl = null;
const browserVoiceWaiters = new Set();

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 2800);
}

function setError(element, message) {
  element.textContent = message;
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const responseText = await response.text();
  let data;

  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new Error(`The server returned an invalid response (${response.status}).`);
  }

  if (!response.ok) {
    const error = new Error(
      data.error || data.message || `Request failed (${response.status}).`
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

function updateCharacterCount() {
  document.getElementById("charCount").textContent =
    `${articleText.value.length.toLocaleString()} / 30,000`;
}

function updateReaderPreview(text) {
  const preview = document.getElementById("readerPreview");
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  preview.replaceChildren(paragraph);
}

function renderAnalysis(result, language) {
  document.getElementById("resultTitle").textContent =
    result.title || "Your content, made clearer";
  document.getElementById("sourceLanguageLabel").textContent =
    `Detected source language: ${result.sourceLanguage || "Other"}`;
  document.getElementById("originalText").textContent =
    result.sourceText || articleText.value;
  document.getElementById("simplifiedText").textContent = result.simplifiedText;
  document.getElementById("summaryText").textContent = result.summary;

  const takeawaysList = document.getElementById("takeawaysList");
  takeawaysList.replaceChildren();
  for (const takeaway of result.keyTakeaways || []) {
    const item = document.createElement("li");
    item.textContent = takeaway;
    takeawaysList.append(item);
  }

  const translation = typeof result.translation === "string"
    ? result.translation.trim()
    : "";
  renderedTranslationLanguage = language;
  hasGeneratedTranslation = Boolean(translation);
  document.getElementById("translationHeading").textContent =
    language === "none" ? "English Summary & Key Takeaways" : `${language} Translation`;
  document.getElementById("translationText").textContent =
    translation || "No translation was returned for this request.";
  document.getElementById("resultsSection").classList.remove("hidden");
  updateReaderPreview(result.simplifiedText);
  document.getElementById("resultsSection").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function getAnalysisExportSections() {
  return {
    title: document.getElementById("resultTitle").textContent,
    sourceLanguage: document.getElementById("sourceLanguageLabel").textContent
      .replace("Detected source language: ", ""),
    simplifiedText: document.getElementById("simplifiedText").textContent,
    summary: document.getElementById("summaryText").textContent,
    keyTakeaways: Array.from(
      document.querySelectorAll("#takeawaysList li"),
      (item) => item.textContent
    ),
    translationHeading: document.getElementById("translationHeading").textContent,
    translation: document.getElementById("translationText").textContent
  };
}

function downloadAnalysisText() {
  const result = getAnalysisExportSections();
  const sections = [
    result.title,
    result.sourceLanguage && `Source language: ${result.sourceLanguage}`,
    "",
    "SIMPLIFIED CONTENT",
    result.simplifiedText,
    "",
    "SUMMARY",
    result.summary,
    "",
    "KEY TAKEAWAYS",
    ...result.keyTakeaways.map((item) => `- ${item}`),
    "",
    result.translationHeading.toLocaleUpperCase(),
    result.translation
  ].filter((line) => line !== null && line !== undefined);
  const blob = new Blob([sections.join("\n")], {
    type: "text/plain;charset=utf-8"
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const fileName = result.title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80) || "vani-analysis";
  link.href = objectUrl;
  link.download = `${fileName}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function printAnalysisAsPdf() {
  const result = getAnalysisExportSections();
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    showToast("Allow pop-ups to print or save this analysis as a PDF.");
    return;
  }
  printWindow.opener = null;
  const takeaways = result.keyTakeaways
    .map((item) => `<li dir="auto">${escapeHtml(item)}</li>`)
    .join("");
  const language = {
    English: "en",
    Hindi: "hi",
    Odia: "or",
    Sanskrit: "sa",
    Punjabi: "pa",
    Urdu: "ur"
  }[result.sourceLanguage] || "en";

  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
    <html lang="${language}">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(result.title)}</title>
        <style>
          body { color: #111; font: 12pt/1.65 Arial, "Noto Sans", sans-serif; margin: 2cm; }
          h1 { font-size: 22pt; }
          h2 { font-size: 15pt; margin-top: 1.5em; }
          p, li { white-space: pre-wrap; overflow-wrap: anywhere; }
          @media print { body { margin: 18mm; } }
        </style>
      </head>
      <body>
        <main>
          <h1>${escapeHtml(result.title)}</h1>
          <p>Source language: ${escapeHtml(result.sourceLanguage)}</p>
          <section aria-labelledby="simplified-heading">
            <h2 id="simplified-heading">Simplified content</h2>
            <p dir="auto">${escapeHtml(result.simplifiedText)}</p>
          </section>
          <section aria-labelledby="summary-heading">
            <h2 id="summary-heading">Summary</h2>
            <p dir="auto">${escapeHtml(result.summary)}</p>
          </section>
          <section aria-labelledby="takeaways-heading">
            <h2 id="takeaways-heading">Key takeaways</h2>
            <ul>${takeaways}</ul>
          </section>
          <section aria-labelledby="translation-heading">
            <h2 id="translation-heading">${escapeHtml(result.translationHeading)}</h2>
            <p dir="auto">${escapeHtml(result.translation)}</p>
          </section>
        </main>
      </body>
    </html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function renderHistory(items) {
  const historyList = document.getElementById("historyList");
  historyList.replaceChildren();

  if (!items.length) {
    document.getElementById("historyStatus").textContent =
      "No saved analyses yet. Your signed-in analyses will appear here.";
    return;
  }

  document.getElementById("historyStatus").textContent =
    `${items.length} saved ${items.length === 1 ? "analysis" : "analyses"} (showing the latest 50).`;

  for (const item of items) {
    const card = document.createElement("article");
    card.className = "history-item";

    const details = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = item.title;
    const metadata = document.createElement("p");
    const date = new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(item.createdAt));
    metadata.textContent =
      `${date} · ${item.readingLevel} · ${item.translationLanguage}`;
    details.append(title, metadata);

    const actions = document.createElement("div");
    actions.className = "history-item-actions";
    const openButton = document.createElement("button");
    openButton.className = "secondary-btn";
    openButton.type = "button";
    openButton.textContent = "Open";
    openButton.setAttribute("aria-label", `Open ${item.title}`);
    openButton.addEventListener("click", () => openHistoryItem(item.id));

    const deleteButton = document.createElement("button");
    deleteButton.className = "secondary-btn";
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.setAttribute("aria-label", `Delete ${item.title}`);
    deleteButton.addEventListener("click", () => deleteHistoryItem(item));
    actions.append(openButton, deleteButton);
    card.append(details, actions);
    historyList.append(card);
  }
}

async function loadAnalysisHistory() {
  const { items } = await requestJson("/api/history");
  renderHistory(items);
}

function showSignedOutAccount() {
  document.getElementById("profileName").textContent = "Vaniॐ Reader";
  document.getElementById("profileEmail").textContent = "Sign in to save history";
  document.getElementById("accountLink").classList.remove("hidden");
  document.getElementById("logoutBtn").classList.add("hidden");
  document.querySelector(".top-avatar").textContent = "V";
  document.querySelector(".profile-avatar").textContent = "V";
  document.getElementById("historyStatus").textContent =
    "Sign in to save and view your analysis history.";
}

async function loadAccountAndHistory() {
  try {
    const { user } = await requestJson("/api/auth/me");
    if (!user) {
      showSignedOutAccount();
      return;
    }
    document.getElementById("profileName").textContent = user.name;
    document.getElementById("profileEmail").textContent = user.email;
    document.getElementById("accountLink").classList.add("hidden");
    document.getElementById("logoutBtn").classList.remove("hidden");
    document.querySelector(".top-avatar").textContent =
      user.name.trim().charAt(0).toLocaleUpperCase() || "V";
    document.querySelector(".profile-avatar").textContent =
      user.name.trim().charAt(0).toLocaleUpperCase() || "V";
    await loadAnalysisHistory();
  } catch (error) {
    if (error.status === 401) {
      showSignedOutAccount();
      return;
    }
    document.getElementById("historyStatus").textContent = error.message;
  }
}

async function openHistoryItem(id) {
  try {
    const item = await requestJson(`/api/history/${encodeURIComponent(id)}`);
    articleText.value = item.sourceText;
    document.getElementById("readingLevel").value = item.readingLevel;
    document.getElementById("language").value = item.translationLanguage;
    documentFile.value = "";
    document.getElementById("fileName").textContent = "No file selected";
    updateCharacterCount();
    renderAnalysis(item, item.translationLanguage);
    document.getElementById("historyNotice").textContent =
      "Opened a saved analysis.";
  } catch (error) {
    showToast(`Could not open saved analysis: ${error.message}`);
  }
}

async function deleteHistoryItem(item) {
  if (!window.confirm(`Delete "${item.title}" from your history?`)) {
    return;
  }

  try {
    await requestJson(`/api/history/${encodeURIComponent(item.id)}`, {
      method: "DELETE"
    });
    await loadAnalysisHistory();
    showToast("Analysis deleted from your history.");
  } catch (error) {
    showToast(`Could not delete saved analysis: ${error.message}`);
  }
}

function saveAccessibilityPreferences() {
  try {
    localStorage.setItem(
      accessibilityPreferenceKey,
      JSON.stringify(accessibilityPreferences)
    );
  } catch (error) {
    showToast(`Could not save accessibility preferences: ${error.message}`);
  }
}

function initializeAccessibilityPreferences() {
  try {
    const stored = localStorage.getItem(accessibilityPreferenceKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const key of Object.keys(accessibilityDefaults)) {
          const value = parsed[key];
          if (
            typeof value === typeof accessibilityDefaults[key] &&
            (typeof value !== "number" || Number.isFinite(value))
          ) {
            accessibilityPreferences[key] = value;
          }
        }
      }
    }
  } catch (error) {
    showToast(`Could not load accessibility preferences: ${error.message}`);
  }

  for (const [id, className, preference] of [
    ["dyslexiaToggle", "dyslexia-mode", "dyslexia"],
    ["contrastToggle", "high-contrast", "highContrast"],
    ["largeTextToggle", "large-text", "largeText"],
    ["colorblindToggle", "colorblind-mode", "colorblind"]
  ]) {
    const active = accessibilityPreferences[preference];
    document.body.classList.toggle(className, active);
    const button = document.getElementById(id);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  const sliders = [
    ["fontSizeSetting", "fontSizeValue", "fontSize", "--reader-font-size", "px", 0],
    ["letterSpacingSetting", "letterSpacingValue", "letterSpacing", "--reader-letter-spacing", "em", 2],
    ["wordSpacingSetting", "wordSpacingValue", "wordSpacing", "--reader-word-spacing", "em", 2],
    ["lineHeightSetting", "lineHeightValue", "lineHeight", "--reader-line-height", "", 1]
  ];
  for (const [inputId, outputId, key, property, unit, precision] of sliders) {
    const input = document.getElementById(inputId);
    const output = document.getElementById(outputId);
    const applyValue = () => {
      const value = Number(input.value);
      accessibilityPreferences[key] = value;
      document.body.style.setProperty(property, `${value}${unit}`);
      output.textContent = `${Number(value.toFixed(precision))} ${unit}`.trim();
    };
    const min = Number(input.min);
    const max = Number(input.max);
    accessibilityPreferences[key] = Math.min(
      max,
      Math.max(min, accessibilityPreferences[key])
    );
    input.value = String(accessibilityPreferences[key]);
    applyValue();
    input.addEventListener("input", applyValue);
    input.addEventListener("change", saveAccessibilityPreferences);
  }
}

async function handleAnalyze() {
  setError(mainError, "");
  const file = documentFile.files[0];
  if (!file && articleText.value.trim().length < 20) {
    setError(mainError, "Enter at least 20 characters or upload a PDF/TXT file.");
    return;
  }

  const formData = new FormData();
  const language = document.getElementById("language").value;
  formData.append("text", articleText.value);
  formData.append("readingLevel", document.getElementById("readingLevel").value);
  formData.append("language", language);
  if (file) {
    formData.append("document", file);
  }

  const originalLabel = analyzeButton.textContent;
  analyzeButton.disabled = true;
  analyzeButton.textContent = "Analyzing...";

  try {
    const result = await requestJson("/api/analyze", {
      method: "POST",
      body: formData
    });
    renderAnalysis(result, language);
    document.getElementById("historyNotice").textContent = result.historySaved
      ? "Saved to your analysis history."
      : "Sign in to save this analysis to your history.";
    if (result.historySaved) {
      await loadAnalysisHistory();
    }
  } catch (error) {
    if (error.data && error.data.analysisResult) {
      renderAnalysis({
        ...error.data.analysisResult,
        sourceText: error.data.sourceText || articleText.value
      }, language);
      document.getElementById("historyNotice").textContent = error.message;
    }
    setError(mainError, error.message);
  } finally {
    analyzeButton.disabled = false;
    analyzeButton.textContent = originalLabel;
  }
}

const speechLanguages = {
  none: { code: "en-IN", name: "English" },
  English: { code: "en-IN", name: "English" },
  Hindi: { code: "hi-IN", name: "Hindi" },
  Odia: { code: "or-IN", name: "Odia" },
  Sanskrit: { code: "sa-IN", name: "Sanskrit" },
  Punjabi: { code: "pa-IN", name: "Punjabi" },
  Urdu: { code: "ur-PK", alternateCodes: ["ur-IN"], name: "Urdu" }
};

function selectedSpeechLanguage(language = document.getElementById("language").value) {
  return speechLanguages[language] || speechLanguages.none;
}

function setAudioStatus(elementId, message) {
  if (elementId) {
    document.getElementById(elementId).textContent = message;
  }
}

function refreshBrowserVoices() {
  if (!("speechSynthesis" in window)) {
    browserVoices = [];
    return;
  }

  browserVoices = window.speechSynthesis.getVoices();
  if (browserVoices.length) {
    for (const resolve of browserVoiceWaiters) {
      resolve(browserVoices);
    }
    browserVoiceWaiters.clear();
  }
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = refreshBrowserVoices;
  refreshBrowserVoices();
}

function loadBrowserVoices() {
  refreshBrowserVoices();
  if (browserVoices.length || !("speechSynthesis" in window)) {
    return Promise.resolve(browserVoices);
  }

  return new Promise((resolve) => {
    let timeout;
    const finish = (voices) => {
      clearTimeout(timeout);
      browserVoiceWaiters.delete(finish);
      resolve(voices);
    };

    browserVoiceWaiters.add(finish);
    timeout = setTimeout(() => finish(browserVoices), 1200);
  });
}

function findBrowserVoice(voices, language) {
  const languageCodes = [
    language.code,
    ...(language.alternateCodes || [])
  ].map((code) => code.toLowerCase());
  const exactVoice = voices.find((voice) =>
    voice.lang && languageCodes.includes(voice.lang.toLowerCase())
  );
  if (exactVoice) {
    return exactVoice;
  }

  const languageBases = new Set(languageCodes.map((code) => code.split("-")[0]));
  return voices.find((voice) =>
    voice.lang && languageBases.has(voice.lang.toLowerCase().split("-")[0])
  );
}

function stopCurrentPlayback() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
}

async function playGeneratedSpeech(text, language, statusElementId, requestId) {
  const response = await fetch("/api/speech", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      text,
      language: language.code
    })
  });

  if (!response.ok) {
    let errorData = {};
    try {
      errorData = await response.json();
    } catch {
      // The server may return a non-JSON error response.
    }
    throw new Error(
      errorData.error || `Multilingual speech request failed (${response.status}).`
    );
  }

  const audioBlob = await response.blob();
  if (requestId !== speechRequestId) {
    return;
  }
  if (!audioBlob.size) {
    throw new Error("The multilingual TTS service returned an empty audio file.");
  }

  activeAudioUrl = URL.createObjectURL(audioBlob);
  activeAudio = new Audio(activeAudioUrl);
  const audio = activeAudio;
  const audioUrl = activeAudioUrl;
  const finishPlayback = (message) => {
    if (requestId !== speechRequestId) {
      return;
    }
    setAudioStatus(statusElementId, message);
    activeAudio = null;
    activeAudioUrl = null;
    URL.revokeObjectURL(audioUrl);
  };

  audio.onended = () => finishPlayback("Finished speaking.");
  audio.onerror = () => finishPlayback("The generated audio could not be played.");
  setAudioStatus(statusElementId, `Playing generated ${language.name} speech...`);
  await audio.play();
}

async function speak(text, language, statusElementId) {
  const content = typeof text === "string" ? text.trim() : "";
  if (!content) {
    setAudioStatus(statusElementId, "There is no text available to read.");
    showToast("There is no text to read yet.");
    return;
  }

  const requestId = ++speechRequestId;
  stopCurrentPlayback();
  setAudioStatus(statusElementId, `Loading a ${language.name} voice...`);

  try {
    const voices = await loadBrowserVoices();
    if (requestId !== speechRequestId) {
      return;
    }

    const voice = findBrowserVoice(voices, language);
    if (
      voice &&
      "speechSynthesis" in window &&
      "SpeechSynthesisUtterance" in window
    ) {
      const utterance = new window.SpeechSynthesisUtterance(content);
      utterance.lang = voice.lang;
      utterance.voice = voice;
      setAudioStatus(statusElementId, `Speaking ${language.name} with ${voice.name}...`);
      utterance.onend = () => {
        if (requestId === speechRequestId) {
          setAudioStatus(statusElementId, "Finished speaking.");
        }
      };
      utterance.onerror = (event) => {
        if (
          requestId !== speechRequestId ||
          event.error === "canceled" ||
          event.error === "interrupted"
        ) {
          return;
        }
        const message = `${language.name} speech failed: ${event.error}.`;
        setAudioStatus(statusElementId, message);
        showToast(message);
      };
      window.speechSynthesis.speak(utterance);
      return;
    }

    setAudioStatus(
      statusElementId,
      `No installed ${language.name} voice is available. Generating multilingual speech...`
    );
    await playGeneratedSpeech(content, language, statusElementId, requestId);
  } catch (error) {
    if (requestId !== speechRequestId) {
      return;
    }
    const message = `${language.name} speech failed: ${error.message}`;
    setAudioStatus(statusElementId, message);
    showToast(message);
  }
}

function pauseOrResumeSpeech(statusElementId) {
  if (activeAudio) {
    if (activeAudio.paused) {
      activeAudio.play()
        .then(() => setAudioStatus(statusElementId, "Resuming speech..."))
        .catch((error) => {
          const message = `Could not resume audio: ${error.message}`;
          setAudioStatus(statusElementId, message);
          showToast(message);
        });
    } else {
      activeAudio.pause();
      setAudioStatus(statusElementId, "Speech paused.");
    }
    return;
  }

  if (!("speechSynthesis" in window)) {
    setAudioStatus(statusElementId, "Nothing is currently playing.");
    return;
  }
  if (window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
    setAudioStatus(statusElementId, "Resuming speech...");
  } else if (window.speechSynthesis.speaking) {
    window.speechSynthesis.pause();
    setAudioStatus(statusElementId, "Speech paused.");
  } else {
    setAudioStatus(statusElementId, "Nothing is currently playing.");
  }
}

function stopSpeech(statusElementId) {
  speechRequestId += 1;
  stopCurrentPlayback();
  setAudioStatus(statusElementId, "Speech stopped.");
}

function setUpVoiceInput() {
  const voiceInputButton = document.getElementById("voiceInputBtn");
  const stopVoiceButton = document.getElementById("stopVoiceBtn");
  const voiceStatus = document.getElementById("voiceStatus");
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    voiceInputButton.addEventListener("click", () => {
      voiceStatus.textContent = "Speech recognition is not supported by this browser.";
    });
    return;
  }

  voiceInputButton.addEventListener("click", () => {
    recognition = new SpeechRecognition();
    recognition.lang = document.getElementById("voiceLanguage").value;
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => {
      voiceStatus.textContent = "Listening...";
      voiceInputButton.disabled = true;
      stopVoiceButton.disabled = false;
    };
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .slice(event.resultIndex)
        .map((result) => result[0].transcript)
        .join(" ")
        .trim();

      if (transcript) {
        articleText.value = `${articleText.value.trim()}${articleText.value.trim() ? " " : ""}${transcript}`;
        updateCharacterCount();
      }
    };
    recognition.onerror = (event) => {
      voiceStatus.textContent = `Speech recognition error: ${event.error}.`;
    };
    recognition.onend = () => {
      voiceStatus.textContent = "Microphone is ready.";
      voiceInputButton.disabled = false;
      stopVoiceButton.disabled = true;
    };

    try {
      recognition.start();
    } catch (error) {
      voiceStatus.textContent = `Could not start speech recognition: ${error.message}`;
      voiceInputButton.disabled = false;
      stopVoiceButton.disabled = true;
    }
  });

  stopVoiceButton.addEventListener("click", () => {
    if (recognition) {
      recognition.stop();
    }
  });
}

async function handleAltText() {
  setError(altError, "");
  const file = imageFile.files[0];
  if (!file) {
    setError(altError, "Choose a PNG, JPG or WEBP image first.");
    return;
  }

  const formData = new FormData();
  formData.append("image", file);
  const originalLabel = altButton.textContent;
  altButton.disabled = true;
  altButton.textContent = "Generating...";

  try {
    const result = await requestJson("/api/alt-text", {
      method: "POST",
      body: formData
    });
    document.getElementById("altText").textContent = result.altText;
    document.getElementById("altOutput").classList.remove("hidden");
  } catch (error) {
    setError(altError, error.message);
  } finally {
    altButton.disabled = false;
    altButton.textContent = originalLabel;
  }
}

articleText.addEventListener("input", updateCharacterCount);
documentFile.addEventListener("change", () => {
  document.getElementById("fileName").textContent =
    documentFile.files[0]?.name || "No file selected";
});
analyzeButton.addEventListener("click", handleAnalyze);

imageFile.addEventListener("change", () => {
  document.getElementById("imageName").textContent =
    imageFile.files[0]?.name || "No file selected";
  document.getElementById("altOutput").classList.add("hidden");
  setError(altError, "");
});
altButton.addEventListener("click", handleAltText);

document.getElementById("previewListenBtn").addEventListener("click", () => {
  speak(document.getElementById("readerPreview").innerText, speechLanguages.none);
});
document.getElementById("listenBtn").addEventListener("click", () => {
  speak(
    document.getElementById("simplifiedText").textContent,
    speechLanguages.none,
    "audioHint"
  );
});
document.getElementById("listenTranslationBtn").addEventListener("click", () => {
  const selectedLanguage = document.getElementById("language").value;
  if (!hasGeneratedTranslation) {
    setAudioStatus(
      "translationAudioStatus",
      "Generate a translation before playing it."
    );
    showToast("Generate a translation before playing it.");
    return;
  }
  if (selectedLanguage !== renderedTranslationLanguage) {
    const message = "The selected language changed. Analyze again to generate its translation.";
    setAudioStatus("translationAudioStatus", message);
    showToast(message);
    return;
  }

  speak(
    document.getElementById("translationText").textContent,
    selectedSpeechLanguage(selectedLanguage),
    "translationAudioStatus"
  );
});
document.getElementById("language").addEventListener("change", () => {
  if (
    renderedTranslationLanguage !== null &&
    document.getElementById("language").value !== renderedTranslationLanguage
  ) {
    setAudioStatus(
      "translationAudioStatus",
      "Analyze again to generate a translation in the selected language."
    );
  }
});
for (const [id, statusElementId] of [
  ["pauseBtn", "audioHint"],
  ["pauseTranslationBtn", "translationAudioStatus"]
]) {
  document.getElementById(id).addEventListener("click", () => {
    pauseOrResumeSpeech(statusElementId);
  });
}
for (const [id, statusElementId] of [
  ["stopBtn", "audioHint"],
  ["stopTranslationBtn", "translationAudioStatus"]
]) {
  document.getElementById(id).addEventListener("click", () => {
    stopSpeech(statusElementId);
  });
}

document.getElementById("copyAltBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(document.getElementById("altText").textContent);
    showToast("Description copied.");
  } catch (error) {
    showToast(`Could not copy the description: ${error.message}`);
  }
});

document.getElementById("downloadTxtBtn").addEventListener("click", downloadAnalysisText);
document.getElementById("printPdfBtn").addEventListener("click", printAnalysisAsPdf);

document.getElementById("pageSearch").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") {
    return;
  }

  const query = event.currentTarget.value.trim().toLocaleLowerCase();
  if (!query) {
    return;
  }

  const match = Array.from(document.querySelectorAll(".main-area section"))
    .find((section) => section.textContent.toLocaleLowerCase().includes(query));
  if (match) {
    match.scrollIntoView({ behavior: "smooth", block: "start" });
  } else {
    showToast("No matching section found.");
  }
});

for (const [id, className, preference] of [
  ["dyslexiaToggle", "dyslexia-mode", "dyslexia"],
  ["contrastToggle", "high-contrast", "highContrast"],
  ["largeTextToggle", "large-text", "largeText"],
  ["colorblindToggle", "colorblind-mode", "colorblind"]
]) {
  const button = document.getElementById(id);
  button.addEventListener("click", () => {
    const active = document.body.classList.toggle(className);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
    accessibilityPreferences[preference] = active;
    saveAccessibilityPreferences();
  });
}

initializeAccessibilityPreferences();

document.getElementById("logoutBtn").addEventListener("click", async () => {
  try {
    await requestJson("/api/auth/logout", { method: "POST" });
    window.location.reload();
  } catch (error) {
    showToast(`Could not sign out: ${error.message}`);
  }
});

setUpVoiceInput();
updateCharacterCount();
loadAccountAndHistory();
