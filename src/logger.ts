import { LogEntry } from './types';

class ConsoleLogger {
  private logs: LogEntry[] = [];
  private maxLogs = 50;
  private isHooked = false;
  private originalConsole: Record<string, (...args: any[]) => void> = {};
  
  // Originals for network tracking
  private originalFetch: typeof window.fetch | null = null;
  private originalXhrOpen: typeof window.XMLHttpRequest.prototype.open | null = null;
  private originalXhrSend: typeof window.XMLHttpRequest.prototype.send | null = null;

  init(maxLogs?: number) {
    if (maxLogs !== undefined) {
      this.maxLogs = maxLogs;
    }

    if (this.isHooked) return;

    // 1. Hook console methods
    const levels: Array<'log' | 'warn' | 'error' | 'info'> = ['log', 'warn', 'error', 'info'];

    levels.forEach((level) => {
      const original = (console as any)[level];
      this.originalConsole[level] = original;

      (console as any)[level] = (...args: any[]) => {
        if (original) {
          original.apply(console, args);
        }

        // Format and store the message
        const message = args
          .map((arg) => {
            if (arg === null) return 'null';
            if (arg === undefined) return 'undefined';
            if (arg instanceof Error) {
              return arg.stack || `${arg.name}: ${arg.message}`;
            }
            if (typeof arg === 'object') {
              try {
                return JSON.stringify(arg);
              } catch {
                return String(arg);
              }
            }
            return String(arg);
          })
          .join(' ');

        this.addLog(level, message);
      };
    });

    // 2. Hook global error events
    if (typeof window !== 'undefined') {
      window.addEventListener('error', this.handleError);
      window.addEventListener('unhandledrejection', this.handleRejection);

      // 3. Hook fetch for network error tracking
      if (window.fetch) {
        this.originalFetch = window.fetch;
        window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
          const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : input.url);
          // Skip our own mock endpoint to avoid loop recursion if we log it
          const isMockFeedback = url.includes('/api/mock-feedback');
          
          try {
            const response = await this.originalFetch!(input, init);
            if (!response.ok && !isMockFeedback) {
              this.addLog('error', `[Network Error] Fetch failed for ${url}: ${response.status} ${response.statusText}`);
            }
            return response;
          } catch (error) {
            if (!isMockFeedback) {
              this.addLog('error', `[Network Error] Fetch failed for ${url}: ${error instanceof Error ? error.message : String(error)}`);
            }
            throw error;
          }
        };
      }

      // 4. Hook XHR for network error tracking
      if (window.XMLHttpRequest) {
        this.originalXhrOpen = window.XMLHttpRequest.prototype.open;
        this.originalXhrSend = window.XMLHttpRequest.prototype.send;

        const self = this;

        window.XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: any[]) {
          (this as any)._url = typeof url === 'string' ? url : url.toString();
          (this as any)._method = method;
          return self.originalXhrOpen!.apply(this, [method, url, ...rest] as any);
        };

        window.XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, ...args: any[]) {
          const xhr = this;
          const originalOnload = xhr.onload;
          const originalOnerror = xhr.onerror;

          xhr.onload = function (this: XMLHttpRequest, ev: ProgressEvent) {
            const url = (xhr as any)._url || '';
            const isMockFeedback = url.includes('/api/mock-feedback');
            if (xhr.status >= 400 && !isMockFeedback) {
              self.addLog('error', `[Network Error] XHR failed for ${url}: ${xhr.status} ${xhr.statusText}`);
            }
            if (originalOnload) {
              originalOnload.apply(this, [ev]);
            }
          };

          xhr.onerror = function (this: XMLHttpRequest, ev: ProgressEvent) {
            const url = (xhr as any)._url || '';
            const isMockFeedback = url.includes('/api/mock-feedback');
            if (!isMockFeedback) {
              self.addLog('error', `[Network Error] XHR failed for ${url}: Network Failure`);
            }
            if (originalOnerror) {
              originalOnerror.apply(this, [ev]);
            }
          };

          return self.originalXhrSend!.apply(xhr, args as any);
        };
      }
    }

    this.isHooked = true;
  }

  private handleError = (event: ErrorEvent) => {
    // Avoid double logging if the error was already logged by console.error
    const msg = event.error instanceof Error 
      ? event.error.stack || event.error.message 
      : event.message;
    this.addLog('error', `[Unhandled Exception] ${msg}`);
  };

  private handleRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg = reason instanceof Error 
      ? reason.stack || reason.message 
      : (typeof reason === 'object' ? JSON.stringify(reason) : String(reason));
    this.addLog('error', `[Unhandled Rejection] ${msg}`);
  };

  private addLog(type: LogEntry['type'], message: string) {
    this.logs.push({
      type,
      message,
      timestamp: new Date().toISOString(),
    });

    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }
  }

  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  clear() {
    this.logs = [];
  }

  destroy() {
    if (!this.isHooked) return;

    // 1. Restore console methods
    Object.entries(this.originalConsole).forEach(([level, original]) => {
      (console as any)[level] = original;
    });
    this.originalConsole = {};

    // 2. Restore global handlers and network APIs
    if (typeof window !== 'undefined') {
      window.removeEventListener('error', this.handleError);
      window.removeEventListener('unhandledrejection', this.handleRejection);

      if (this.originalFetch) {
        window.fetch = this.originalFetch;
        this.originalFetch = null;
      }

      if (this.originalXhrOpen) {
        window.XMLHttpRequest.prototype.open = this.originalXhrOpen;
        this.originalXhrOpen = null;
      }

      if (this.originalXhrSend) {
        window.XMLHttpRequest.prototype.send = this.originalXhrSend;
        this.originalXhrSend = null;
      }
    }

    this.logs = [];
    this.isHooked = false;
  }
}

export const consoleLogger = new ConsoleLogger();
