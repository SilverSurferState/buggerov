import { initBuggerov, BuggerovPayload, generateMarkdownReport } from '../src/index';

// Fetch interceptor to catch the mock webhook POST
const originalFetch = window.fetch;
window.fetch = async function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : input.url);

  if (url.includes('/api/mock-feedback')) {
    try {
      if (init && init.body) {
        const payload: BuggerovPayload = JSON.parse(init.body as string);
        displayPayload(payload);
        
        // Return a mock successful response
        return new Response(JSON.stringify({ success: true, message: 'Captured by demo interceptor' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    } catch (e) {
      console.error('Failed to parse mock payload:', e);
    }
  }

  return originalFetch.call(this, input, init);
};

// In-memory list to store all caught bug reports
const capturedBugs: BuggerovPayload[] = [];

// Combined Markdown generator for batch exporting
function generateCombinedMarkdown(bugs: BuggerovPayload[]): string {
  if (bugs.length === 0) return '';
  
  let md = `# Combined Bug Reports Summary\n\n`;
  md += `* **Generated on**: ${new Date().toLocaleString()}\n`;
  md += `* **Total Bugs**: ${bugs.length}\n\n`;
  md += `----\n\n`;

  bugs.forEach((bug, index) => {
    const logsText = bug.metadata.logs && bug.metadata.logs.length > 0
      ? bug.metadata.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.message}`).join('\n')
      : 'No logs captured.';

    md += `## Bug #${index + 1} - ${new Date(bug.metadata.timestamp).toLocaleString()}\n\n`;
    md += `**Description**:\n${bug.note}\n\n`;
    
    md += `### Environment Metadata\n`;
    md += `- **URL**: ${bug.metadata.url}\n`;
    md += `- **Page Title**: ${bug.metadata.title}\n`;
    md += `- **OS**: ${bug.metadata.os}\n`;
    md += `- **Browser**: ${bug.metadata.browser}\n`;
    md += `- **Viewport**: ${bug.metadata.viewportWidth} × ${bug.metadata.viewportHeight}\n`;
    md += `- **Screen**: ${bug.metadata.screenWidth} × ${bug.metadata.screenHeight}\n`;
    md += `- **User Agent**: \`${bug.metadata.userAgent}\`\n`;
    
    if (bug.metadata.custom && Object.keys(bug.metadata.custom).length > 0) {
      md += `- **Custom Parameters**: \`${JSON.stringify(bug.metadata.custom)}\`\n`;
    }
    md += `\n`;

    md += `### Console Logs\n`;
    md += `\`\`\`\n`;
    md += logsText;
    md += `\n\`\`\`\n\n`;

    md += `### Screenshot Preview\n`;
    md += `![Bug Screenshot](${bug.screenshot})\n\n`;
    md += `----\n\n`;
  });

  return md;
}

// Function to update the list display in the webhook catcher column
function updateWebhookCatcherUI() {
  const container = document.getElementById('payload-pre');
  const countBadge = document.getElementById('bug-count-badge');
  const batchCopyBtn = document.getElementById('btn-batch-copy-md');
  const batchDownloadBtn = document.getElementById('btn-batch-download-md');

  if (!container) return;

  // Update bug count badge
  if (countBadge) {
    countBadge.innerText = capturedBugs.length.toString();
  }

  // Toggle batch button visibility
  if (capturedBugs.length > 0) {
    if (batchCopyBtn) batchCopyBtn.style.display = 'inline-flex';
    if (batchDownloadBtn) batchDownloadBtn.style.display = 'inline-flex';
  } else {
    if (batchCopyBtn) batchCopyBtn.style.display = 'none';
    if (batchDownloadBtn) batchDownloadBtn.style.display = 'none';
  }

  // Clear container
  container.innerHTML = '';

  // Render empty state if no bugs
  if (capturedBugs.length === 0) {
    container.innerHTML = `
      <div class="empty-state" id="payload-empty-state">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span style="font-weight: 600; font-size: 15px; margin-bottom: 4px;">No Feedback Submitted Yet</span>
        <span>Click the widget floating button in the bottom right corner, write feedback, and click Send.</span>
      </div>
    `;
    return;
  }

  // Render bug cards (newest first)
  for (let i = capturedBugs.length - 1; i >= 0; i--) {
    const bug = capturedBugs[i];
    const index = i;

    const bugCard = document.createElement('div');
    bugCard.className = 'bug-card';
    bugCard.setAttribute('style', `
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-bottom: 4px;
      transition: border-color 0.2s ease;
    `);

    // Header info
    const header = document.createElement('div');
    header.setAttribute('style', 'display: flex; justify-content: space-between; align-items: center;');
    header.innerHTML = `
      <span style="font-weight: 800; font-size: 14px; color: var(--primary); font-family: var(--font-mono);">BUG #${index + 1}</span>
      <span style="font-size: 11px; color: var(--text-muted);">${new Date(bug.metadata.timestamp).toLocaleTimeString()}</span>
    `;

    // Note / Comment
    const note = document.createElement('p');
    note.setAttribute('style', 'margin: 0; font-size: 14px; font-weight: 500; color: #fff; line-height: 1.5;');
    note.innerText = bug.note;

    // Thumbnail container
    const imgContainer = document.createElement('div');
    imgContainer.setAttribute('style', `
      position: relative;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid var(--border);
      cursor: zoom-in;
      height: 120px;
      background: #121214;
      display: flex;
      align-items: center;
      justify-content: center;
    `);
    imgContainer.title = 'Click to preview screenshot in full resolution';

    const img = document.createElement('img');
    img.src = bug.screenshot;
    img.setAttribute('style', 'width: 100%; height: 100%; object-fit: contain;');
    imgContainer.appendChild(img);

    imgContainer.addEventListener('click', () => {
      const lightboxModal = document.getElementById('lightbox-modal');
      const lightboxImg = document.getElementById('lightbox-img') as HTMLImageElement;
      if (lightboxModal && lightboxImg) {
        lightboxImg.src = bug.screenshot;
        lightboxModal.style.display = 'flex';
        setTimeout(() => lightboxModal.classList.add('active'), 10);
      }
    });

    // Metadata details
    const metaBadges = document.createElement('div');
    metaBadges.setAttribute('style', 'display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px;');
    metaBadges.innerHTML = `
      <span style="background: rgba(255,255,255,0.05); color: var(--text-muted); padding: 3px 8px; border-radius: 6px; font-weight: 500;">${bug.metadata.os}</span>
      <span style="background: rgba(255,255,255,0.05); color: var(--text-muted); padding: 3px 8px; border-radius: 6px; font-weight: 500;">${bug.metadata.browser}</span>
      <span style="background: rgba(255,255,255,0.05); color: var(--text-muted); padding: 3px 8px; border-radius: 6px; font-weight: 500;">${bug.metadata.viewportWidth}×${bug.metadata.viewportHeight}</span>
    `;

    // Individual Exporter Actions
    const actionContainer = document.createElement('div');
    actionContainer.setAttribute('style', 'display: flex; gap: 8px; border-top: 1px solid var(--border); padding-top: 12px; margin-top: 4px;');

    const individualCopyBtn = document.createElement('button');
    individualCopyBtn.className = 'btn btn-outline';
    individualCopyBtn.setAttribute('style', 'flex: 1; padding: 6px 12px; font-size: 11px; justify-content: center;');
    individualCopyBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
      </svg>
      <span>Copy MD</span>
    `;

    const individualDownloadBtn = document.createElement('button');
    individualDownloadBtn.className = 'btn btn-outline';
    individualDownloadBtn.setAttribute('style', 'flex: 1; padding: 6px 12px; font-size: 11px; justify-content: center;');
    individualDownloadBtn.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      <span>Download MD</span>
    `;

    const markdownReport = generateMarkdownReport(bug.note, bug.screenshot, bug.metadata);

    individualCopyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(markdownReport);
        const span = individualCopyBtn.querySelector('span');
        if (span) span.textContent = 'Copied!';
        individualCopyBtn.style.borderColor = 'var(--success)';
        setTimeout(() => {
          if (span) span.textContent = 'Copy MD';
          individualCopyBtn.style.borderColor = '';
        }, 1500);
      } catch (err) {
        console.error('Failed to copy markdown:', err);
      }
    });

    individualDownloadBtn.addEventListener('click', () => {
      const dateStr = new Date(bug.metadata.timestamp).toISOString().replace(/[:.]/g, '-');
      const blob = new Blob([markdownReport], { type: 'text/markdown;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `bug-report-${index + 1}-${dateStr}.md`);
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    });

    actionContainer.appendChild(individualCopyBtn);
    actionContainer.appendChild(individualDownloadBtn);

    // Append all components
    bugCard.appendChild(header);
    bugCard.appendChild(note);
    bugCard.appendChild(imgContainer);
    bugCard.appendChild(metaBadges);
    bugCard.appendChild(actionContainer);
    
    container.appendChild(bugCard);
  }
}

// Function to handle incoming Webhook payloads
function displayPayload(payload: BuggerovPayload) {
  // Add payload to accumulator array
  capturedBugs.push(payload);
  
  // Re-render UI list
  updateWebhookCatcherUI();
}

// Global widget instance
let activeWidget: any = null;

// Initialize Buggerov with current UI options
function initDemoWidget() {
  const themeEl = document.getElementById('demo-theme-select') as HTMLSelectElement;
  const metadataEl = document.getElementById('demo-custom-metadata') as HTMLInputElement;
  const webhookEl = document.getElementById('demo-webhook-input') as HTMLInputElement;

  let customMetadataObj = {};
  try {
    customMetadataObj = JSON.parse(metadataEl.value);
  } catch (e) {
    console.error('Invalid JSON for custom metadata. Using empty object.');
  }

  const webhookUrl = webhookEl.value.trim();

  // Set up configuration
  activeWidget = initBuggerov({
    webhookUrl: webhookUrl || undefined,
    theme: themeEl.value as 'auto' | 'light' | 'dark',
    buttonText: 'Report Bug',
    buttonPosition: 'bottom-right',
    customMetadata: customMetadataObj,
    onSuccess: () => {
      console.log('[Demo] Webhook reported successfully!');
    },
    onError: (err) => {
      console.error('[Demo] Webhook reports failed:', err);
    }
  });
}

// Bind Configuration Actions
document.getElementById('btn-reinit')?.addEventListener('click', () => {
  initDemoWidget();
  console.log('[Demo] Buggerov re-initialized with new configs');
});

// Bind Logger Test Buttons
document.getElementById('btn-log-info')?.addEventListener('click', () => {
  console.log('User action tracked. Current epoch time:', Date.now());
});

document.getElementById('btn-log-warn')?.addEventListener('click', () => {
  console.warn('Staging alert: Api latency exceeded threshold limit.');
});

document.getElementById('btn-log-error')?.addEventListener('click', () => {
  console.error(new Error('AuthException: session expired or token signature is invalid.'));
});

// Bind Clear View Button
document.getElementById('btn-clear-payload')?.addEventListener('click', () => {
  // Clear bugs array
  capturedBugs.length = 0;
  updateWebhookCatcherUI();
  console.log('[Demo] Webhook Catcher bug reports cleared');
});

// Bind Batch Markdown Copy Actions
document.getElementById('btn-batch-copy-md')?.addEventListener('click', async () => {
  const combinedMarkdown = generateCombinedMarkdown(capturedBugs);
  const copyBtn = document.getElementById('btn-batch-copy-md');
  try {
    await navigator.clipboard.writeText(combinedMarkdown);
    if (copyBtn) {
      copyBtn.innerText = 'Copied!';
      copyBtn.style.borderColor = 'var(--success)';
      setTimeout(() => {
        copyBtn.innerText = 'Copy All (.md)';
        copyBtn.style.borderColor = '';
      }, 2000);
    }
  } catch (err) {
    console.error('Failed to copy combined markdown:', err);
  }
});

// Bind Batch Markdown Download Actions
document.getElementById('btn-batch-download-md')?.addEventListener('click', () => {
  const combinedMarkdown = generateCombinedMarkdown(capturedBugs);
  const blob = new Blob([combinedMarkdown], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `combined-bug-reports-${Date.now()}.md`);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
});

// Initial startup
initDemoWidget();
console.log('[Demo] Sandbox ready. Trigger logs or test reporter widget!');

// Bind Lightbox Modal Close Actions
const lightboxModal = document.getElementById('lightbox-modal');
const lightboxClose = document.getElementById('lightbox-close');

const closeLightbox = () => {
  if (lightboxModal) {
    lightboxModal.classList.remove('active');
    setTimeout(() => {
      lightboxModal.style.display = 'none';
    }, 300);
  }
};

lightboxModal?.addEventListener('click', closeLightbox);
lightboxClose?.addEventListener('click', closeLightbox);
// Stop click propagation on the image itself so it doesn't close
document.getElementById('lightbox-img')?.addEventListener('click', (e) => {
  e.stopPropagation();
});

