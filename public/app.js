const articleText = document.getElementById("articleText");
const documentFile = document.getElementById("documentFile");
const mainError = document.getElementById("mainError");
const analyzeButton = document.getElementById("analyzeBtn");
const imageFile = document.getElementById("imageFile");
const altButton = document.getElementById("altBtn");
const altError = document.getElementById("altError");
const toast = document.getElementById("toast");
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
    throw new Error(data.error || data.message || `Request failed (${response.status}).`);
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
  } catch (error) {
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

for (const [id, className] of [
  ["dyslexiaToggle", "dyslexia-mode"],
  ["contrastToggle", "high-contrast"],
  ["largeTextToggle", "large-text"],
  ["colorblindToggle", "colorblind-mode"]
]) {
  const button = document.getElementById(id);
  button.addEventListener("click", () => {
    const active = document.body.classList.toggle(className);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

setUpVoiceInput();
updateCharacterCount();
