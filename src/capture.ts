/**
 * Helper to dynamically load html2canvas.
 * Tries dynamic import, falls back to CDN if bundler/environment doesn't support it,
 * or checks global window object.
 */
async function loadHtml2Canvas(): Promise<any> {
  // 1. Check window global
  if ((window as any).html2canvas) {
    return (window as any).html2canvas;
  }

  // 2. Try dynamic import (supported in modern bundlers / ESM environments)
  try {
    const module = await import('html2canvas');
    if (module && module.default) {
      return module.default;
    }
  } catch (err) {
    // Silently fall back to CDN
  }

  // 3. Fallback to CDN script loading
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    script.crossOrigin = 'anonymous';
    script.id = 'buggerov-html2canvas-cdn';
    
    script.onload = () => {
      if ((window as any).html2canvas) {
        resolve((window as any).html2canvas);
      } else {
        reject(new Error('html2canvas loaded from CDN but window.html2canvas is not defined.'));
      }
    };
    
    script.onerror = () => {
      reject(new Error('Failed to load html2canvas library from CDN.'));
    };

    document.head.appendChild(script);
  });
}

/**
 * Capture screenshot of the entire body.
 * Excludes elements with the ID 'buggerov-root' or class 'buggerov-exclude'.
 */
export async function captureScreenshot(drawingCanvas?: HTMLCanvasElement | null): Promise<string> {
  const html2canvas = await loadHtml2Canvas();

  const originalScrollTop = window.scrollY || document.documentElement.scrollTop;
  const originalScrollLeft = window.scrollX || document.documentElement.scrollLeft;

  // Dynamically determine body background color to prevent transparent/black screenshot
  let bgColor = '#ffffff';
  try {
    const computedBg = window.getComputedStyle(document.body).backgroundColor;
    if (computedBg && computedBg !== 'transparent' && computedBg !== 'rgba(0, 0, 0, 0)') {
      bgColor = computedBg;
    } else {
      const isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      bgColor = isDark ? '#09090b' : '#ffffff';
    }
  } catch (e) {
    // Ignore
  }

  try {
    const canvas = await html2canvas(document.body, {
      useCORS: true,
      allowTaint: false, // Must be false to allow canvas.toDataURL() with external assets
      logging: false,
      backgroundColor: bgColor,
      scrollX: originalScrollLeft,
      scrollY: originalScrollTop,
      x: originalScrollLeft,
      y: originalScrollTop,
      width: window.innerWidth,
      height: window.innerHeight,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      ignoreElements: (element: HTMLElement) => {
        return (
          element.id === 'buggerov-root' || 
          element.classList.contains('buggerov-exclude') ||
          element.tagName === 'SCRIPT'
        );
      },
    });

    if (drawingCanvas) {
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(drawingCanvas, 0, 0, canvas.width, canvas.height);
      }
    }

    return canvas.toDataURL('image/png');
  } catch (error) {
    console.error('[Buggerov] Screenshot capture failed:', error);
    throw error;
  }
}
