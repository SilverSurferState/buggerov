import { BuggerovConfig, BuggerovMetadata, BuggerovPayload } from './types';
import { consoleLogger } from './logger';
import { captureScreenshot } from './capture';
import styles from './style.css?inline';

// Simple OS and Browser detector
function detectOS(ua: string): string {
  if (ua.indexOf('Win') !== -1) return 'Windows';
  if (ua.indexOf('Mac') !== -1) return 'macOS';
  if (ua.indexOf('Linux') !== -1) return 'Linux';
  if (ua.indexOf('Android') !== -1) return 'Android';
  if (ua.indexOf('like Mac') !== -1) return 'iOS';
  return 'Unknown';
}

function detectBrowser(ua: string): string {
  if (ua.indexOf('Firefox') !== -1) return 'Firefox';
  if (ua.indexOf('SamsungBrowser') !== -1) return 'Samsung Browser';
  if (ua.indexOf('Opera') !== -1 || ua.indexOf('OPR') !== -1) return 'Opera';
  if (ua.indexOf('Trident') !== -1) return 'Internet Explorer';
  if (ua.indexOf('Edge') !== -1 || ua.indexOf('Edg') !== -1) return 'Edge';
  if (ua.indexOf('Chrome') !== -1) return 'Chrome';
  if (ua.indexOf('Safari') !== -1) return 'Safari';
  return 'Unknown';
}

export class BuggerovWidget {
  private config: BuggerovConfig;
  private root: HTMLDivElement | null = null;
  private canvasOverlay: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private toolbar: HTMLDivElement | null = null;
  private modal: HTMLDivElement | null = null;
  private fab: HTMLButtonElement | null = null;

  // Drawing state
  private isDrawing = false;
  private startX = 0;
  private startY = 0;
  private currentX = 0;
  private currentY = 0;
  private rects: Array<{ x: number; y: number; w: number; h: number }> = [];

  constructor(config: BuggerovConfig) {
    this.config = {
      buttonText: 'Report Bug',
      buttonPosition: 'bottom-right',
      theme: 'auto',
      ...config,
    };
  }

  init() {
    this.injectStyles();
    this.createRoot();
    this.createFAB();
  }

  private injectStyles() {
    if (document.getElementById('buggerov-styles')) return;
    const styleTag = document.createElement('style');
    styleTag.id = 'buggerov-styles';
    styleTag.classList.add('buggerov-exclude');
    styleTag.textContent = styles;
    document.head.appendChild(styleTag);
  }

  private createRoot() {
    const existing = document.getElementById('buggerov-root');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    this.root = document.createElement('div');
    this.root.id = 'buggerov-root';
    
    // Apply theme class
    if (this.config.theme === 'light') {
      this.root.classList.add('theme-light');
    } else if (this.config.theme === 'dark') {
      this.root.classList.add('theme-dark');
    } else {
      this.root.classList.add('theme-auto');
    }

    document.body.appendChild(this.root);
  }

  private createFAB() {
    if (!this.root) return;

    this.fab = document.createElement('button');
    this.fab.className = `buggerov-fab buggerov-position-${this.config.buttonPosition}`;
    this.fab.innerHTML = `
      <svg viewBox="0 0 24 24">
        <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z" fill="none" stroke="currentColor"/>
        <path d="M12 6v6l4 2" fill="none" stroke="currentColor"/>
        <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor"/>
        <path d="M12 9v6M9 12h6" stroke="currentColor" stroke-linecap="round"/>
      </svg>
      <span>${this.config.buttonText}</span>
    `;

    this.fab.addEventListener('click', () => this.startFeedbackFlow());
    this.root.appendChild(this.fab);
  }

  private startFeedbackFlow() {
    if (this.fab) this.fab.style.display = 'none';
    this.rects = [];
    this.enterAnnotationMode();
  }

  private enterAnnotationMode() {
    if (!this.root) return;

    // Create full screen overlay canvas
    this.canvasOverlay = document.createElement('canvas');
    this.canvasOverlay.className = 'buggerov-canvas-overlay';
    this.canvasOverlay.width = window.innerWidth;
    this.canvasOverlay.height = window.innerHeight;
    this.root.appendChild(this.canvasOverlay);

    this.ctx = this.canvasOverlay.getContext('2d');
    this.setupCanvasDrawing();

    // Create annotation toolbar
    this.toolbar = document.createElement('div');
    this.toolbar.className = 'buggerov-toolbar buggerov-exclude';
    this.toolbar.innerHTML = `
      <button class="buggerov-tool-btn active" id="buggerov-tool-rect" title="Draw highlight box">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="3" width="18" height="18" rx="2" />
        </svg>
      </button>
      <button class="buggerov-tool-btn danger" id="buggerov-tool-clear" title="Clear highlights">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </svg>
      </button>
      <div style="width: 1px; background: var(--border-color); margin: 4px 0;"></div>
      <button class="buggerov-tool-btn active" style="background: var(--accent-color); color: #ffffff;" id="buggerov-tool-capture" title="Confirm and capture">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </button>
      <button class="buggerov-tool-btn" id="buggerov-tool-cancel" title="Cancel reporting">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    `;

    this.root.appendChild(this.toolbar);
    
    // Animate toolbar entrance
    setTimeout(() => {
      if (this.toolbar) this.toolbar.classList.add('active');
    }, 50);

    // Bind toolbar actions
    document.getElementById('buggerov-tool-clear')?.addEventListener('click', () => {
      this.rects = [];
      this.redrawCanvas();
    });

    document.getElementById('buggerov-tool-capture')?.addEventListener('click', () => {
      this.confirmAndCapture();
    });

    document.getElementById('buggerov-tool-cancel')?.addEventListener('click', () => {
      this.exitAnnotationMode();
      if (this.fab) this.fab.style.display = 'flex';
    });

    // Disable scrolling during annotation
    document.body.style.overflow = 'hidden';
  }

  private setupCanvasDrawing() {
    if (!this.canvasOverlay) return;

    const getMousePos = (e: MouseEvent | TouchEvent) => {
      const rect = this.canvasOverlay!.getBoundingClientRect();
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    };

    const onStart = (e: MouseEvent | TouchEvent) => {
      this.isDrawing = true;
      const pos = getMousePos(e);
      this.startX = pos.x;
      this.startY = pos.y;
      this.currentX = pos.x;
      this.currentY = pos.y;
    };

    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!this.isDrawing) return;
      // Prevent mobile drag scrolling
      if (e.cancelable) e.preventDefault();
      
      const pos = getMousePos(e);
      this.currentX = pos.x;
      this.currentY = pos.y;
      this.redrawCanvas();
      this.drawActiveRect();
    };

    const onEnd = () => {
      if (!this.isDrawing) return;
      this.isDrawing = false;
      
      const w = this.currentX - this.startX;
      const h = this.currentY - this.startY;
      
      // Only register shape if it's large enough (prevent accidental clicks)
      if (Math.abs(w) > 8 || Math.abs(h) > 8) {
        this.rects.push({
          x: Math.min(this.startX, this.currentX),
          y: Math.min(this.startY, this.currentY),
          w: Math.abs(w),
          h: Math.abs(h),
        });
      }
      this.redrawCanvas();
    };

    this.canvasOverlay.addEventListener('mousedown', onStart);
    this.canvasOverlay.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);

    this.canvasOverlay.addEventListener('touchstart', onStart, { passive: false });
    this.canvasOverlay.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
  }

  private redrawCanvas() {
    if (!this.ctx || !this.canvasOverlay) return;
    this.ctx.clearRect(0, 0, this.canvasOverlay.width, this.canvasOverlay.height);

    // Draw saved rectangles
    this.ctx.lineWidth = 3;
    this.ctx.strokeStyle = this.config.theme === 'light' ? '#ef4444' : '#ff453a';
    this.ctx.fillStyle = 'rgba(255, 69, 58, 0.15)';

    this.rects.forEach((r) => {
      this.ctx!.fillRect(r.x, r.y, r.w, r.h);
      this.ctx!.strokeRect(r.x, r.y, r.w, r.h);
    });
  }

  private drawActiveRect() {
    if (!this.ctx) return;
    this.ctx.lineWidth = 3;
    this.ctx.strokeStyle = this.config.theme === 'light' ? '#ef4444' : '#ff453a';
    this.ctx.fillStyle = 'rgba(255, 69, 58, 0.15)';
    this.ctx.setLineDash([6, 4]);

    const x = Math.min(this.startX, this.currentX);
    const y = Math.min(this.startY, this.currentY);
    const w = Math.abs(this.currentX - this.startX);
    const h = Math.abs(this.currentY - this.startY);

    this.ctx.fillRect(x, y, w, h);
    this.ctx.strokeRect(x, y, w, h);
    this.ctx.setLineDash([]); // Reset dash
  }

  private async confirmAndCapture() {
    if (!this.toolbar) return;
    
    // Hide toolbar to exclude it from the screenshot
    this.toolbar.style.display = 'none';

    // Show a minor loading indicator in a toast
    const loadingToast = this.showToast('Capturing screenshot...', 'info');

    try {
      // Capture screenshot. Pass canvasOverlay to overlay user drawings.
      const screenshotDataUrl = await captureScreenshot(this.canvasOverlay);
      
      // Close toast
      loadingToast.remove();

      // Clear annotation overlay from view
      this.exitAnnotationMode();

      // Show Feedback Form Modal
      this.openFeedbackModal(screenshotDataUrl);
    } catch (err) {
      loadingToast.remove();
      this.showToast('Failed to take screenshot', 'error');
      this.exitAnnotationMode();
      if (this.fab) this.fab.style.display = 'flex';
    }
  }

  private exitAnnotationMode() {
    if (this.canvasOverlay && this.canvasOverlay.parentNode) {
      this.canvasOverlay.parentNode.removeChild(this.canvasOverlay);
    }
    if (this.toolbar && this.toolbar.parentNode) {
      this.toolbar.parentNode.removeChild(this.toolbar);
    }
    this.canvasOverlay = null;
    this.ctx = null;
    this.toolbar = null;
    
    // Restore scrolling
    document.body.style.overflow = '';
  }

  private openFeedbackModal(screenshot: string) {
    if (!this.root) return;

    this.modal = document.createElement('div');
    this.modal.className = 'buggerov-modal-overlay buggerov-exclude';
    this.modal.innerHTML = `
      <div class="buggerov-card">
        <div class="buggerov-header">
          <h3>Submit Bug Report</h3>
          <button class="buggerov-close-btn" id="buggerov-modal-close" title="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="buggerov-body">
          <div class="buggerov-form-group">
            <label for="buggerov-note">What is wrong?</label>
            <textarea id="buggerov-note" class="buggerov-textarea" placeholder="e.g. Buttons are misaligned on Safari mobile..." autofocus></textarea>
          </div>
          <div class="buggerov-form-group">
            <label>Annotated Screenshot</label>
            <div class="buggerov-preview-container">
              <img class="buggerov-preview-img" src="${screenshot}" alt="Screenshot preview" />
              <span class="buggerov-metadata-badge">${window.innerWidth} × ${window.innerHeight}</span>
            </div>
          </div>
        <div class="buggerov-footer">
          <button class="buggerov-btn buggerov-btn-secondary" id="buggerov-modal-cancel">Cancel</button>
          <button class="buggerov-btn buggerov-btn-primary" id="buggerov-modal-submit">
            ${this.config.webhookUrl ? 'Send Feedback' : 'Generate Report'}
          </button>
        </div>
      </div>
    `;

    this.root.appendChild(this.modal);

    // Bind event listeners
    const noteEl = document.getElementById('buggerov-note') as HTMLTextAreaElement;
    const submitBtn = document.getElementById('buggerov-modal-submit') as HTMLButtonElement;
    
    document.getElementById('buggerov-modal-close')?.addEventListener('click', () => this.closeFeedbackModal());
    document.getElementById('buggerov-modal-cancel')?.addEventListener('click', () => this.closeFeedbackModal());
    
    submitBtn.addEventListener('click', async () => {
      const note = noteEl.value.trim();
      if (!note) {
        noteEl.focus();
        noteEl.style.borderColor = 'var(--danger-color)';
        return;
      }
      
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="buggerov-spinner"></span>';
      
      await this.submitFeedback(screenshot, note);
    });

    // Enter animation
    setTimeout(() => {
      if (this.modal) this.modal.classList.add('active');
    }, 50);
  }

  private closeFeedbackModal() {
    if (this.modal) {
      this.modal.classList.remove('active');
      const modalRef = this.modal;
      setTimeout(() => {
        if (modalRef && modalRef.parentNode) {
          modalRef.parentNode.removeChild(modalRef);
        }
      }, 300);
      this.modal = null;
    }
    if (this.fab) this.fab.style.display = 'flex';
  }

  private async submitFeedback(screenshot: string, note: string) {
    const ua = navigator.userAgent;
    const metadata: BuggerovMetadata = {
      url: window.location.href,
      title: document.title,
      timestamp: new Date().toISOString(),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      userAgent: ua,
      os: detectOS(ua),
      browser: detectBrowser(ua),
      logs: consoleLogger.getLogs(),
      custom: typeof this.config.customMetadata === 'function'
        ? this.config.customMetadata()
        : this.config.customMetadata || {},
    };

    const payload: BuggerovPayload = {
      screenshot,
      note,
      metadata,
    };

    try {
      if (this.config.webhookUrl) {
        const response = await fetch(this.config.webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...this.config.customHeaders,
          },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          throw new Error(`Webhook responded with status ${response.status}`);
        }
        this.showToast('Feedback submitted successfully!', 'success');
      } else {
        this.showToast('Bug report generated!', 'success');
      }

      this.showSuccessScreen(screenshot, note, metadata);

      if (this.config.onSuccess) {
        this.config.onSuccess();
      }
    } catch (error) {
      console.error('[Buggerov] Failed to submit feedback:', error);
      this.showToast('Failed to send bug report.', 'error');
      
      const submitBtn = document.getElementById('buggerov-modal-submit') as HTMLButtonElement;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = this.config.webhookUrl ? 'Send Feedback' : 'Generate Report';
      }

      if (this.config.onError) {
        this.config.onError(error as Error);
      }
    }
  }

  private showSuccessScreen(screenshot: string, note: string, metadata: BuggerovMetadata) {
    if (!this.modal) return;
    const card = this.modal.querySelector('.buggerov-card');
    if (!card) return;

    const markdown = generateMarkdownReport(note, screenshot, metadata);

    card.innerHTML = `
      <div class="buggerov-header">
        <h3>Report Ready!</h3>
        <button class="buggerov-close-btn" id="buggerov-success-close" title="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
      <div class="buggerov-body" style="text-align: center; padding: 24px 20px;">
        <div style="width: 48px; height: 48px; border-radius: 50%; background: rgba(48, 209, 88, 0.15); color: var(--success-color); display: flex; align-items: center; justify-content: center; margin: 0 auto 16px;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <h4 style="margin: 0 0 8px; font-size: 16px; font-weight: 700;">
          ${this.config.webhookUrl ? 'Feedback submitted successfully!' : 'Bug report generated successfully!'}
        </h4>
        <p style="margin: 0 0 24px; font-size: 13px; color: var(--text-secondary); line-height: 1.4;">
          ${this.config.webhookUrl ? 'Sent to destination endpoint. You can also export a copy below.' : 'Export or copy the details to paste into GitHub, Slack or email.'}
        </p>
        
        <div style="display: flex; flex-direction: column; gap: 10px;">
          <button class="buggerov-btn buggerov-btn-primary" id="buggerov-btn-download-md" style="width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Export as Markdown (.md)
          </button>
          <button class="buggerov-btn buggerov-btn-secondary" id="buggerov-btn-copy-md" style="width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
            <span id="buggerov-copy-text">Copy Markdown to Clipboard</span>
          </button>
        </div>
      </div>
      <div class="buggerov-footer">
        <button class="buggerov-btn buggerov-btn-secondary" id="buggerov-success-done" style="width: 100%;">Close</button>
      </div>
    `;

    document.getElementById('buggerov-success-close')?.addEventListener('click', () => this.closeFeedbackModal());
    document.getElementById('buggerov-success-done')?.addEventListener('click', () => this.closeFeedbackModal());

    document.getElementById('buggerov-btn-download-md')?.addEventListener('click', () => {
      const dateStr = new Date(metadata.timestamp).toISOString().replace(/[:.]/g, '-');
      this.downloadMarkdownFile(`bug-report-${dateStr}.md`, markdown);
    });

    const copyBtn = document.getElementById('buggerov-btn-copy-md');
    const copyText = document.getElementById('buggerov-copy-text');
    copyBtn?.addEventListener('click', async () => {
      const copied = await this.copyToClipboard(markdown);
      if (copied && copyText) {
        copyText.textContent = 'Copied!';
        if (copyBtn) copyBtn.style.borderColor = 'var(--success-color)';
        setTimeout(() => {
          if (copyText) copyText.textContent = 'Copy Markdown to Clipboard';
          if (copyBtn) copyBtn.style.borderColor = '';
        }, 2000);
      }
    });
  }

  private downloadMarkdownFile(filename: string, content: string) {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  private async copyToClipboard(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      return true;
    } catch (err) {
      console.error('Clipboard copy failed:', err);
      return false;
    }
  }

  private showToast(message: string, type: 'success' | 'error' | 'info'): HTMLDivElement {
    const toast = document.createElement('div');
    toast.className = `buggerov-toast buggerov-exclude ${type}`;
    
    let icon = '';
    if (type === 'success') {
      icon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12" /></svg>';
    } else if (type === 'error') {
      icon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>';
    } else {
      icon = '<span class="buggerov-spinner" style="width: 14px; height: 14px; border-width: 1.5px;"></span>';
    }

    toast.innerHTML = `${icon}<span>${message}</span>`;
    
    if (this.root) {
      this.root.appendChild(toast);
      
      // Animate in
      setTimeout(() => {
        toast.classList.add('active');
      }, 50);

      // Auto dismiss success/error toasts
      if (type !== 'info') {
        setTimeout(() => {
          toast.classList.remove('active');
          setTimeout(() => {
            if (toast.parentNode) {
              toast.parentNode.removeChild(toast);
            }
          }, 300);
        }, 4000);
      }
    }

    return toast;
  }
}

export function generateMarkdownReport(note: string, screenshot: string, metadata: BuggerovMetadata): string {
  const logBlock = metadata.logs.length > 0 
    ? metadata.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.message}`).join('\n')
    : 'No logs captured.';

  return `# Bug Report - ${new Date(metadata.timestamp).toLocaleString()}

**Description**:
${note}

## Environment Metadata
- **URL**: ${metadata.url}
- **Page Title**: ${metadata.title}
- **OS**: ${metadata.os}
- **Browser**: ${metadata.browser}
- **Viewport**: ${metadata.viewportWidth} × ${metadata.viewportHeight}
- **Screen Resolution**: ${metadata.screenWidth} × ${metadata.screenHeight}
- **User Agent**: \`${metadata.userAgent}\`
- **Custom Parameters**: ${JSON.stringify(metadata.custom, null, 2)}

## Developer Console Logs
\`\`\`
${logBlock}
\`\`\`

## Screenshot Preview
![Buggerov Screenshot](${screenshot})
`;
}

