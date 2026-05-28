export interface LogEntry {
  type: 'log' | 'warn' | 'error' | 'info';
  message: string;
  timestamp: string;
}

export interface BuggerovMetadata {
  url: string;
  title: string;
  timestamp: string;
  viewportWidth: number;
  viewportHeight: number;
  screenWidth: number;
  screenHeight: number;
  userAgent: string;
  os: string;
  browser: string;
  logs: LogEntry[];
  custom: Record<string, any>;
}

export interface BuggerovPayload {
  screenshot: string;
  note: string;
  metadata: BuggerovMetadata;
}

export interface BuggerovConfig {
  /**
   * The destination URL where the bug report payload (JSON) will be POSTed.
   */
  webhookUrl?: string;

  /**
   * Whether the bug reporter widget is enabled.
   * Can be a boolean or a function returning a boolean.
   * Defaults to `process.env.NODE_ENV !== 'production'` if available, or true.
   */
  enabled?: boolean | (() => boolean);

  /**
   * Text displayed on the floating action button.
   * Defaults to "Report Bug".
   */
  buttonText?: string;

  /**
   * Position of the floating button on the screen.
   * Defaults to "bottom-right".
   */
  buttonPosition?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

  /**
   * Custom metadata to include in the bug report.
   * Can be an object or a function returning an object.
   */
  customMetadata?: Record<string, any> | (() => Record<string, any>);

  /**
   * UI Theme of the widget.
   * Defaults to "auto" (respects user system settings).
   */
  theme?: 'light' | 'dark' | 'auto';

  /**
   * Maximum number of recent console logs to capture.
   * Defaults to 50.
   */
  maxLogs?: number;

  /**
   * Custom HTTP headers to include in the webhook POST request.
   */
  customHeaders?: Record<string, string>;

  /**
   * Callback fired when the report is successfully submitted.
   */
  onSuccess?: () => void;

  /**
   * Callback fired if sending the report fails.
   */
  onError?: (error: Error) => void;
}
