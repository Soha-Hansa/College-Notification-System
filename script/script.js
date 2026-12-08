/**
 * College Notice Portal — Frontend Logic (ES6)
 *
 * Handles:
 *  - Text notice form validation, character counting, loading state, and feedback
 *  - PDF drag-and-drop / file browsing, validation (extension, MIME, 10 MB max), and feedback
 *
 * Backend AWS integrations (API Gateway & S3) are intentionally left as TODOs.
 */

const MAX_MESSAGE_LENGTH = 2000;
const NEAR_LIMIT_THRESHOLD = 1800;
const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

document.addEventListener("DOMContentLoaded", () => {
    initializeTextNoticeForm();
    initializePDFUpload();
});

/* ==========================================================================
   Text Notice Section
   ========================================================================== */

/**
 * Sets up event listeners, character counter, and submit handling
 * for the "Send a Text Notice" form.
 */
function initializeTextNoticeForm() {
    const form = document.getElementById("textNoticeForm");
    const textarea = document.getElementById("noticeMessage");
    const charCounter = document.getElementById("charCounter");
    const submitBtn = document.getElementById("sendNoticeBtn");
    const feedbackEl = document.getElementById("textNoticeFeedback");

    if (!form || !textarea || !charCounter || !submitBtn || !feedbackEl) {
        return;
    }

    let isSending = false;

    function updateCounter() {
        const length = textarea.value.length;
        charCounter.textContent = `${length} / ${MAX_MESSAGE_LENGTH} characters`;
        charCounter.classList.toggle("is-near-limit", length >= NEAR_LIMIT_THRESHOLD);
    }

    function setLoadingState(loading) {
        isSending = loading;
        submitBtn.disabled = loading;
        submitBtn.classList.toggle("is-loading", loading);
        submitBtn.setAttribute("aria-busy", String(loading));
        textarea.disabled = loading;

        const label = submitBtn.querySelector(".btn-label");
        if (label) {
            label.textContent = loading ? "Sending..." : "Send Notice";
        }
    }

    textarea.addEventListener("input", () => {
        updateCounter();
        // Clear any previous feedback once the user begins editing again
        if (!feedbackEl.hidden) {
            clearFeedback(feedbackEl);
        }
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        // Prevent duplicate submissions while a request is in progress
        if (isSending) {
            return;
        }

        clearFeedback(feedbackEl);

        const trimmedMessage = textarea.value.trim();
        const validation = validateMessage(trimmedMessage);

        if (!validation.valid) {
            showFeedback(feedbackEl, "error", validation.error);
            textarea.focus();
            return;
        }

        setLoadingState(true);

        try {
            await sendNotice(trimmedMessage);

            // Clear the textarea only after a confirmed successful submission
            textarea.value = "";
            updateCounter();
            showFeedback(
                feedbackEl,
                "success",
                "Notice sent successfully to subscribed email recipients."
            );
        } catch (error) {
            // Keep the user's message intact and the form usable on error
            const errorMessage =
                error && error.message
                    ? error.message
                    : "Unable to send notice right now. Please try again.";
            showFeedback(feedbackEl, "error", errorMessage);
        } finally {
            setLoadingState(false);
        }
    });

    updateCounter();
}

/**
 * Validates the trimmed notice text before submission.
 * @param {string} message
 * @returns {{ valid: boolean, error?: string }}
 */
function validateMessage(message) {
    if (!message || message.length === 0) {
        return {
            valid: false,
            error: "Please enter a notice message before sending."
        };
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
        return {
            valid: false,
            error: `Notice message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`
        };
    }

    return { valid: true };
}

/**
 * Sends a text notice to subscribed email recipients.
 * @param {string} message - Trimmed notice text.
 * @returns {Promise<void>}
 */
async function sendNotice(message) {
    const response = await fetch(
        "https://omi76yk1qk.execute-api.eu-north-1.amazonaws.com/notify",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: message
            })
        }
    );

    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.error || "Failed to send notice");
    }

    return result;
}

/* ==========================================================================
   PDF Upload Section
   ========================================================================== */

/**
 * Sets up file browsing, drag-and-drop, file removal, validation,
 * and submit handling for the "Upload PDF Notice" card.
 */
function initializePDFUpload() {
    const form = document.getElementById("pdfUploadForm");
    const fileInput = document.getElementById("pdfFileInput");
    const dropZone = document.getElementById("dropZone");
    const browseBtn = document.getElementById("browseFileBtn");
    const selectedFileCard = document.getElementById("selectedFileCard");
    const selectedFileName = document.getElementById("selectedFileName");
    const selectedFileSize = document.getElementById("selectedFileSize");
    const removeFileBtn = document.getElementById("removeFileBtn");
    const uploadBtn = document.getElementById("uploadPdfBtn");
    const progressContainer = document.getElementById("uploadProgressContainer");
    const feedbackEl = document.getElementById("pdfUploadFeedback");

    if (
        !form ||
        !fileInput ||
        !dropZone ||
        !browseBtn ||
        !selectedFileCard ||
        !selectedFileName ||
        !selectedFileSize ||
        !removeFileBtn ||
        !uploadBtn ||
        !progressContainer ||
        !feedbackEl
    ) {
        return;
    }

    let selectedFile = null;
    let isUploading = false;

    function updateSelectedFileUI(file) {
        if (file) {
            selectedFileName.textContent = file.name;
            selectedFileSize.textContent = formatFileSize(file.size);
            selectedFileCard.hidden = false;
        } else {
            selectedFileName.textContent = "";
            selectedFileSize.textContent = "";
            selectedFileCard.hidden = true;
        }
    }

    function clearSelectedFile() {
        selectedFile = null;
        fileInput.value = "";
        updateSelectedFileUI(null);
    }

    function setLoadingState(loading) {
        isUploading = loading;
        uploadBtn.disabled = loading;
        uploadBtn.classList.toggle("is-loading", loading);
        uploadBtn.setAttribute("aria-busy", String(loading));
        removeFileBtn.disabled = loading;
        browseBtn.disabled = loading;
        fileInput.disabled = loading;
        dropZone.classList.toggle("is-disabled", loading);
        progressContainer.hidden = !loading;

        const label = uploadBtn.querySelector(".btn-label");
        if (label) {
            label.textContent = loading ? "Uploading..." : "Upload PDF";
        }
    }

    function applySelectedFile(file) {
        clearFeedback(feedbackEl);
        const result = handleFileSelection(file);

        if (!result.valid) {
            clearSelectedFile();
            showFeedback(feedbackEl, "error", result.error);
            return;
        }

        selectedFile = result.file;
        updateSelectedFileUI(selectedFile);
    }

    // Trigger native file picker from Browse button or drop zone
    browseBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (!isUploading) {
            fileInput.click();
        }
    });

    dropZone.addEventListener("click", () => {
        if (!isUploading) {
            fileInput.click();
        }
    });

    dropZone.addEventListener("keydown", (event) => {
        if (event.target !== dropZone || isUploading) {
            return;
        }
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            fileInput.click();
        }
    });

    fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (file) {
            applySelectedFile(file);
        }
    });

    // Drag-and-drop handlers
    dropZone.addEventListener("dragenter", (event) => {
        event.preventDefault();
        if (!isUploading) {
            dropZone.classList.add("is-dragover");
        }
    });

    dropZone.addEventListener("dragover", (event) => {
        event.preventDefault();
        if (!isUploading) {
            dropZone.classList.add("is-dragover");
        }
    });

    dropZone.addEventListener("dragleave", (event) => {
        if (!dropZone.contains(event.relatedTarget)) {
            dropZone.classList.remove("is-dragover");
        }
    });

    dropZone.addEventListener("drop", (event) => {
        event.preventDefault();
        dropZone.classList.remove("is-dragover");

        if (isUploading) {
            return;
        }

        const files = event.dataTransfer && event.dataTransfer.files;
        if (!files || files.length === 0) {
            return;
        }

        if (files.length > 1) {
            showFeedback(feedbackEl, "error", "Please select only one PDF file at a time.");
            return;
        }

        applySelectedFile(files[0]);
    });

    // Prevent browser from opening dropped files outside the drop zone
    document.addEventListener("dragover", (event) => {
        event.preventDefault();
    });

    document.addEventListener("drop", (event) => {
        if (!dropZone.contains(event.target)) {
            event.preventDefault();
        }
    });

    removeFileBtn.addEventListener("click", () => {
        if (isUploading) {
            return;
        }
        clearSelectedFile();
        clearFeedback(feedbackEl);
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        // Prevent duplicate submissions while an upload is active
        if (isUploading) {
            return;
        }

        clearFeedback(feedbackEl);

        if (!selectedFile) {
            showFeedback(feedbackEl, "error", "Please select a PDF file before uploading.");
            return;
        }

        const validation = validatePDF(selectedFile);
        if (!validation.valid) {
            showFeedback(feedbackEl, "error", validation.error);
            return;
        }

        setLoadingState(true);

        try {
            await uploadPDF(selectedFile);

            // Reset form only after a confirmed successful upload
            clearSelectedFile();
            showFeedback(
                feedbackEl,
                "success",
                "PDF notice uploaded successfully to storage."
            );
        } catch (error) {
            // Keep selected file intact so the user can retry or remove it
            const errorMessage =
                error && error.message
                    ? error.message
                    : "Unable to upload PDF right now. Please try again.";
            showFeedback(feedbackEl, "error", errorMessage);
        } finally {
            setLoadingState(false);
        }
    });
}

/**
 * Validates a newly selected file and prepares it for UI display.
 * @param {File} file
 * @returns {{ valid: boolean, file?: File, error?: string }}
 */
function handleFileSelection(file) {
    const validation = validatePDF(file);
    if (!validation.valid) {
        return { valid: false, error: validation.error };
    }
    return { valid: true, file };
}

/**
 * Validates file presence, .pdf extension, application/pdf MIME type, and 10 MB limit.
 * @param {File} file
 * @returns {{ valid: boolean, error?: string }}
 */
function validatePDF(file) {
    if (!file) {
        return {
            valid: false,
            error: "No file selected. Please choose a PDF file."
        };
    }

    const hasPdfExtension = file.name.toLowerCase().endsWith(".pdf");
    const hasPdfMimeType = file.type === "application/pdf";

    if (!hasPdfExtension || !hasPdfMimeType) {
        return {
            valid: false,
            error: "Invalid file type. Only valid PDF files (.pdf) are allowed."
        };
    }

    if (file.size === 0) {
        return {
            valid: false,
            error: "The selected PDF file is empty. Please choose a valid document."
        };
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
        return {
            valid: false,
            error: "File size exceeds the 10 MB limit. Please select a smaller PDF."
        };
    }

    return { valid: true };
}

/**
 * Uploads a validated PDF notice file to Amazon S3.
 * @param {File} file - Validated PDF file.
 * @returns {Promise<void>}
 */
const API_BASE_URL = "https://omi76yk1qk.execute-api.eu-north-1.amazonaws.com";

async function uploadPDF(file) {
    // Step 1: API থেকে upload URL চাওয়া
    const urlResponse = await fetch(`${API_BASE_URL}/upload-url`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            filename: file.name
        })
    });

    const urlResult = await urlResponse.json();

    if (!urlResponse.ok) {
        throw new Error(urlResult.error || "Failed to get upload URL");
    }

    // Step 2: Presigned URL ব্যবহার করে PDF S3-তে upload
    const uploadResponse = await fetch(urlResult.uploadUrl, {
        method: "PUT",
        headers: {
            "Content-Type": "application/pdf"
        },
        body: file
    });

    if (!uploadResponse.ok) {
        throw new Error("PDF upload to S3 failed");
    }
}

/* ==========================================================================
   Shared UI & Formatting Helpers
   ========================================================================== */

/**
 * Displays a success or error message inside the specified feedback container.
 * @param {HTMLElement} container
 * @param {"success" | "error"} type
 * @param {string} message
 */
function showFeedback(container, type, message) {
    container.textContent = "";
    container.className = `feedback-banner is-${type}`;

    const iconWrapper = document.createElement("span");
    iconWrapper.className = "feedback-icon";
    iconWrapper.setAttribute("aria-hidden", "true");
    iconWrapper.innerHTML =
        type === "success"
            ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
            : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';

    const textNode = document.createElement("span");
    textNode.className = "feedback-message";
    textNode.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "feedback-close";
    closeBtn.setAttribute("aria-label", "Dismiss message");
    closeBtn.title = "Dismiss";
    closeBtn.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    closeBtn.addEventListener("click", () => {
        clearFeedback(container);
    });

    container.appendChild(iconWrapper);
    container.appendChild(textNode);
    container.appendChild(closeBtn);
    container.hidden = false;
}

/**
 * Hides and clears a feedback container.
 * @param {HTMLElement} container
 */
function clearFeedback(container) {
    container.hidden = true;
    container.textContent = "";
    container.className = "feedback-banner";
}

/**
 * Formats a byte count into a human-readable file size string.
 * @param {number} bytes
 * @returns {string}
 */
function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) {
        return "0 B";
    }
    if (bytes < 1024) {
        return `${bytes} B`;
    }
    const kb = bytes / 1024;
    if (kb < 1024) {
        return `${kb.toFixed(1)} KB`;
    }
    const mb = kb / 1024;
    return `${mb.toFixed(2)} MB`;
}
