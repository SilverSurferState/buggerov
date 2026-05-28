import { BuggerovConfig } from './types';
import { consoleLogger } from './logger';
import { BuggerovWidget } from './widget';

declare const process: any;

export * from './types';
export { consoleLogger } from './logger';
export { generateMarkdownReport, generateCombinedMarkdownReport } from './widget';

/**
 * Helper to check if the current environment is a Dev or QA/Staging environment.
 */
function isDevOrQA(): boolean {
  // Check common bundler variables
  try {
    if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV) {
      if (process.env.NODE_ENV !== 'production') return true;
    }
  } catch {
    // Ignore ReferenceError for process
  }

  // Check Vite meta env
  try {
    if (typeof import.meta !== 'undefined' && (import.meta as any).env) {
      const env = (import.meta as any).env;
      if (env.DEV || env.MODE === 'development' || env.MODE === 'staging') return true;
    }
  } catch {
    // Ignore syntax errors in environment that does not support import.meta
  }

  // Check Hostname / URL patterns
  if (typeof window !== 'undefined' && window.location && window.location.hostname) {
    const host = window.location.hostname.toLowerCase();
    
    // Local hostnames
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      host.endsWith('.local')
    ) {
      return true;
    }

    // Common QA/Staging environment keywords
    const devKeywords = ['dev', 'stage', 'staging', 'qa', 'test', 'preview', 'beta', 'sandbox'];
    if (devKeywords.some(keyword => host.includes(keyword))) {
      return true;
    }
  }

  return false;
}

/**
 * Initialize Buggerov visual feedback widget.
 * 
 * @param config Configuration options for the reporter.
 * @returns The initialized BuggerovWidget instance, or null if disabled in this environment.
 */
export function initBuggerov(config: BuggerovConfig): BuggerovWidget | null {
  // Determine if plugin should run
  let isEnabled = false;

  if (config.enabled !== undefined) {
    isEnabled = typeof config.enabled === 'function' ? config.enabled() : config.enabled;
  } else {
    isEnabled = isDevOrQA();
  }

  if (!isEnabled) {
    console.log('[Buggerov] Disabled in this environment.');
    return null;
  }

  // Start intercepting console logs
  consoleLogger.init(config.maxLogs);

  const widget = new BuggerovWidget(config);

  // Safely mount once DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => widget.init());
  } else {
    widget.init();
  }

  return widget;
}
