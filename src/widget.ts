import { BuggerovConfig, BuggerovMetadata, BuggerovPayload } from './types';
import { consoleLogger } from './logger';
import { captureScreenshot } from './capture';
import './style.css';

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
  private fab: HTMLDivElement | null = null;
  private capturedFeedback: BuggerovPayload[] = [];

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
    try {
      const stored = sessionStorage.getItem('_buggerov_feedback');
      if (stored) {
        this.capturedFeedback = JSON.parse(stored);
      }
    } catch (e) {
      console.warn('[Buggerov] Failed to load stored feedback', e);
    }
    this.createRoot();
    this.createFAB();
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

    this.fab = document.createElement('div');
    this.fab.className = `buggerov-fab-container buggerov-position-${this.config.buttonPosition} buggerov-exclude`;
    this.fab.innerHTML = `
      <button class="buggerov-fab" id="buggerov-fab-report" title="Report Bug">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="m8 2 1.88 1.88"/>
          <path d="M14.12 3.88 16 2"/>
          <path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/>
          <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/>
          <path d="M12 7.13V20"/>
          <path d="M5 12h2"/>
          <path d="M17 12h2"/>
          <path d="M4 8.5h3"/>
          <path d="M17 8.5h3"/>
          <path d="M5 15.5h2"/>
          <path d="M17 15.5h2"/>
        </svg>
        <span>${this.config.buttonText}</span>
      </button>
      <button class="buggerov-fab-sub" id="buggerov-fab-list" title="Session Reports Dashboard">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="8" y1="6" x2="21" y2="6"/>
          <line x1="8" y1="12" x2="21" y2="12"/>
          <line x1="8" y1="18" x2="21" y2="18"/>
          <line x1="3" y1="6" x2="3.01" y2="6"/>
          <line x1="3" y1="12" x2="3.01" y2="12"/>
          <line x1="3" y1="18" x2="3.01" y2="18"/>
        </svg>
        <span class="buggerov-fab-badge" id="buggerov-badge-count" style="display: none;">0</span>
      </button>
    `;

    this.root.appendChild(this.fab);

    // Bind event listeners
    const reportBtn = this.fab.querySelector('#buggerov-fab-report');
    const listBtn = this.fab.querySelector('#buggerov-fab-list');

    reportBtn?.addEventListener('click', () => this.startFeedbackFlow());
    listBtn?.addEventListener('click', () => this.openDashboardModal());

    this.updateBadge();
  }

  private updateBadge() {
    if (!this.fab) return;
    const badge = this.fab.querySelector('#buggerov-badge-count') as HTMLSpanElement;
    if (badge) {
      const count = this.capturedFeedback.length;
      badge.textContent = count.toString();
      if (count > 0) {
        badge.style.display = 'flex';
      } else {
        badge.style.display = 'none';
      }
    }
  }

  private saveFeedback() {
    try {
      sessionStorage.setItem('_buggerov_feedback', JSON.stringify(this.capturedFeedback));
    } catch (e) {
      console.warn('[Buggerov] Failed to store feedback', e);
    }
    this.updateBadge();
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
        </div>
        <div class="buggerov-footer">
          <button class="buggerov-btn buggerov-btn-secondary" id="buggerov-modal-cancel">Cancel</button>
          <button class="buggerov-btn buggerov-btn-primary" id="buggerov-modal-submit">
            Submit Report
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

    // Save locally
    this.capturedFeedback.push(payload);
    this.saveFeedback();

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
        this.showToast('Report captured & webhook submitted!', 'success');
      } else {
        this.showToast('Report captured locally!', 'success');
      }

      this.closeFeedbackModal();

      if (this.config.onSuccess) {
        this.config.onSuccess();
      }
    } catch (error) {
      console.error('[Buggerov] Failed to submit feedback:', error);
      // We still saved it locally, so inform the user but close the modal
      this.showToast('Saved locally, but webhook failed.', 'error');
      
      this.closeFeedbackModal();

      if (this.config.onError) {
        this.config.onError(error as Error);
      }
    }
  }

  private openDashboardModal() {
    if (!this.root) return;

    if (this.fab) this.fab.style.display = 'none';

    this.modal = document.createElement('div');
    this.modal.className = 'buggerov-modal-overlay buggerov-exclude';
    this.modal.innerHTML = `
      <div class="buggerov-card buggerov-dashboard-card">
        <div class="buggerov-header">
          <div style="display: flex; align-items: center; gap: 8px;">
            <h3>Session Reports</h3>
            <span class="buggerov-count-badge" id="buggerov-dash-count">0</span>
          </div>
          <button class="buggerov-close-btn" id="buggerov-dash-close" title="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="buggerov-body buggerov-dashboard-body" id="buggerov-dash-body">
          <!-- Reports list or empty state goes here -->
        </div>
        <div class="buggerov-footer" style="justify-content: space-between; align-items: center; border-top: 1px solid var(--border-color); padding-top: 16px; margin-top: 0;">
          <div>
            <button class="buggerov-btn buggerov-btn-secondary danger" id="buggerov-dash-clear-all" style="padding: 8px 14px; font-size: 13px;">Clear All</button>
          </div>
          <div style="display: flex; gap: 10px;">
            <button class="buggerov-btn buggerov-btn-secondary" id="buggerov-dash-copy-all" style="display: flex; align-items: center; gap: 6px; padding: 8px 14px; font-size: 13px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
              </svg>
              Copy All
            </button>
            <button class="buggerov-btn buggerov-btn-primary" id="buggerov-dash-export-all" style="display: flex; align-items: center; gap: 6px; padding: 8px 14px; font-size: 13px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Export All (.md)
            </button>
          </div>
        </div>
      </div>
    `;

    this.root.appendChild(this.modal);

    // Bind basic layout elements
    document.getElementById('buggerov-dash-close')?.addEventListener('click', () => this.closeFeedbackModal());
    document.getElementById('buggerov-dash-clear-all')?.addEventListener('click', () => this.clearAllReports());
    document.getElementById('buggerov-dash-copy-all')?.addEventListener('click', () => this.copyAllReports());
    document.getElementById('buggerov-dash-export-all')?.addEventListener('click', () => this.exportAllReports());

    this.renderDashboardList();

    // Enter animation
    setTimeout(() => {
      if (this.modal) this.modal.classList.add('active');
    }, 50);
  }

  private renderDashboardList() {
    const body = document.getElementById('buggerov-dash-body');
    const countBadge = document.getElementById('buggerov-dash-count');
    const clearBtn = document.getElementById('buggerov-dash-clear-all') as HTMLButtonElement;
    const copyBtn = document.getElementById('buggerov-dash-copy-all') as HTMLButtonElement;
    const exportBtn = document.getElementById('buggerov-dash-export-all') as HTMLButtonElement;

    if (!body) return;

    const count = this.capturedFeedback.length;
    if (countBadge) countBadge.textContent = count.toString();

    // Enable/disable buttons based on empty state
    if (clearBtn) clearBtn.disabled = count === 0;
    if (copyBtn) copyBtn.disabled = count === 0;
    if (exportBtn) exportBtn.disabled = count === 0;

    if (count === 0) {
      body.innerHTML = `
        <div class="buggerov-empty-state">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M21 12H3" />
            <path d="M12 3v18" />
          </svg>
          <h4 style="margin: 0 0 6px; font-size: 16px; font-weight: 700; color: var(--text-color);">No reports captured yet</h4>
          <p style="margin: 0; font-size: 13px; color: var(--text-secondary); line-height: 1.4;">
            Use the "Report Bug" button to capture and add bug reports to this session list.
          </p>
        </div>
      `;
      return;
    }

    let listHtml = '<div class="buggerov-reports-list">';
    this.capturedFeedback.forEach((item, index) => {
      const timeStr = new Date(item.metadata.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const dateStr = new Date(item.metadata.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
      
      listHtml += `
        <div class="buggerov-report-item" data-index="${index}">
          <div class="buggerov-report-thumb-container" data-index="${index}">
            <img class="buggerov-report-thumb" src="${item.screenshot}" alt="Bug thumbnail" />
            <div class="buggerov-thumb-overlay">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                <line x1="11" y1="8" x2="11" y2="14"></line>
                <line x1="8" y1="11" x2="14" y2="11"></line>
              </svg>
            </div>
          </div>
          <div class="buggerov-report-details">
            <div>
              <div class="buggerov-report-header-line">
                <span class="buggerov-report-time">${dateStr}, ${timeStr}</span>
                <span class="buggerov-report-meta-text" title="${item.metadata.os} - ${item.metadata.browser} (${item.metadata.viewportWidth}x${item.metadata.viewportHeight})">
                  ${item.metadata.os} • ${item.metadata.browser} • ${item.metadata.viewportWidth}×${item.metadata.viewportHeight}
                </span>
              </div>
              <p class="buggerov-report-note">${this.escapeHtml(item.note)}</p>
            </div>
            <div class="buggerov-report-actions">
              <button class="buggerov-report-action-btn" data-action="copy" data-index="${index}">Copy MD</button>
              <button class="buggerov-report-action-btn" data-action="export" data-index="${index}">Export</button>
              <button class="buggerov-report-action-btn" data-action="toggle-logs" data-index="${index}">Logs (${item.metadata.logs.length})</button>
              <button class="buggerov-report-action-btn danger" data-action="delete" data-index="${index}">Delete</button>
            </div>
            <div class="buggerov-report-logs" id="buggerov-logs-${index}" style="display: none; margin-top: 10px; background: rgba(0, 0, 0, 0.2); border-radius: 6px; padding: 8px; max-height: 120px; overflow-y: auto;">
              <pre style="margin: 0; font-family: monospace; font-size: 11px; white-space: pre-wrap; color: var(--text-secondary);">${this.formatLogs(item.metadata.logs)}</pre>
            </div>
          </div>
        </div>
      `;
    });
    listHtml += '</div>';
    body.innerHTML = listHtml;

    // Attach click events on items
    body.querySelectorAll('.buggerov-report-thumb-container').forEach(thumb => {
      thumb.addEventListener('click', (e) => {
        const target = e.currentTarget as HTMLElement;
        const index = parseInt(target.getAttribute('data-index') || '0', 10);
        const item = this.capturedFeedback[index];
        if (item) {
          this.openLightbox(item.screenshot);
        }
      });
    });

    body.querySelectorAll('.buggerov-report-action-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const target = e.currentTarget as HTMLButtonElement;
        const action = target.getAttribute('data-action');
        const index = parseInt(target.getAttribute('data-index') || '0', 10);
        const item = this.capturedFeedback[index];
        if (!item) return;

        if (action === 'delete') {
          this.capturedFeedback.splice(index, 1);
          this.saveFeedback();
          this.renderDashboardList();
          this.showToast('Report deleted', 'success');
        } else if (action === 'copy') {
          const md = generateMarkdownReport(item.note, item.screenshot, item.metadata);
          const copied = await this.copyToClipboard(md);
          if (copied) {
            target.textContent = 'Copied!';
            target.style.borderColor = 'var(--success-color)';
            setTimeout(() => {
              target.textContent = 'Copy MD';
              target.style.borderColor = '';
            }, 2000);
          }
        } else if (action === 'export') {
          const md = generateMarkdownReport(item.note, item.screenshot, item.metadata);
          const dateStr = new Date(item.metadata.timestamp).toISOString().replace(/[:.]/g, '-');
          this.downloadMarkdownFile(`bug-report-${dateStr}.md`, md);
        } else if (action === 'toggle-logs') {
          const logsEl = document.getElementById(`buggerov-logs-${index}`);
          if (logsEl) {
            const isHidden = logsEl.style.display === 'none';
            logsEl.style.display = isHidden ? 'block' : 'none';
            target.textContent = isHidden ? 'Hide Logs' : `Logs (${item.metadata.logs.length})`;
          }
        }
      });
    });
  }

  private clearAllReports() {
    if (confirm('Are you sure you want to clear all bug reports in this session?')) {
      this.capturedFeedback = [];
      this.saveFeedback();
      this.renderDashboardList();
      this.showToast('Cleared all session reports', 'success');
    }
  }

  private async copyAllReports() {
    const md = generateCombinedMarkdownReport(this.capturedFeedback);
    const copied = await this.copyToClipboard(md);
    if (copied) {
      const copyBtn = document.getElementById('buggerov-dash-copy-all') as HTMLButtonElement;
      if (copyBtn) {
        const originalText = copyBtn.innerHTML;
        copyBtn.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--success-color)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          Copied!
        `;
        copyBtn.style.borderColor = 'var(--success-color)';
        setTimeout(() => {
          copyBtn.innerHTML = originalText;
          copyBtn.style.borderColor = '';
        }, 2000);
      }
      this.showToast('Copied all reports to clipboard', 'success');
    }
  }

  private exportAllReports() {
    const md = generateCombinedMarkdownReport(this.capturedFeedback);
    const dateStr = new Date().toISOString().replace(/[:.]/g, '-');
    this.downloadMarkdownFile(`buggerov-session-reports-${dateStr}.md`, md);
    this.showToast('Exported markdown file', 'success');
  }

  private openLightbox(src: string) {
    if (!this.root) return;

    const lightbox = document.createElement('div');
    lightbox.className = 'buggerov-lightbox buggerov-exclude';
    lightbox.innerHTML = `
      <button class="buggerov-lightbox-close" title="Close Lightbox">&times;</button>
      <img class="buggerov-lightbox-img" src="${src}" alt="Screenshot Lightbox" />
    `;

    this.root.appendChild(lightbox);

    // Event listeners to close
    lightbox.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.classList.contains('buggerov-lightbox') || target.classList.contains('buggerov-lightbox-close')) {
        lightbox.remove();
      }
    });

    // Prevent closing when clicking the image itself
    lightbox.querySelector('.buggerov-lightbox-img')?.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    // Keyboard support for Escape to close lightbox
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        lightbox.remove();
        document.removeEventListener('keydown', handleKeyDown);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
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

  private formatLogs(logs: any[]): string {
    if (!logs || logs.length === 0) return 'No logs captured.';
    return logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.message}`).join('\n');
  }

  private escapeHtml(str: string): string {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}

export function generateMarkdownReport(note: string, screenshot: string, metadata: BuggerovMetadata): string {
  const logBlock = metadata.logs && metadata.logs.length > 0 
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

export function generateCombinedMarkdownReport(reports: BuggerovPayload[]): string {
  if (reports.length === 0) return '# No Bug Reports Captured\n';
  
  let md = `# Buggerov Session Bug Reports - Capture Session\n`;
  md += `Generated on: ${new Date().toLocaleString()}\n`;
  md += `Total Reports: ${reports.length}\n\n`;
  md += `---\n\n`;

  reports.forEach((item, index) => {
    md += `## Report #${index + 1} - ${new Date(item.metadata.timestamp).toLocaleString()}\n\n`;
    md += `**Description**:\n${item.note}\n\n`;
    md += `### Environment Metadata\n`;
    md += `- **URL**: ${item.metadata.url}\n`;
    md += `- **Page Title**: ${item.metadata.title}\n`;
    md += `- **OS**: ${item.metadata.os}\n`;
    md += `- **Browser**: ${item.metadata.browser}\n`;
    md += `- **Viewport**: ${item.metadata.viewportWidth} × ${item.metadata.viewportHeight}\n`;
    md += `- **Screen Resolution**: ${item.metadata.screenWidth} × ${item.metadata.screenHeight}\n`;
    md += `- **User Agent**: \`${item.metadata.userAgent}\`\n`;
    md += `- **Custom Parameters**: ${JSON.stringify(item.metadata.custom, null, 2)}\n\n`;

    md += `### Developer Console Logs\n`;
    const logBlock = item.metadata.logs && item.metadata.logs.length > 0 
      ? item.metadata.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.message}`).join('\n')
      : 'No logs captured.';
    md += `\`\`\`\n${logBlock}\n\`\`\`\n\n`;

    md += `### Screenshot Preview\n`;
    md += `![Buggerov Screenshot](${item.screenshot})\n\n`;
    
    if (index < reports.length - 1) {
      md += `---\n\n`;
    }
  });

  return md;
}
