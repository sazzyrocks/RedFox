import '@testing-library/jest-dom';
import { vi } from 'vitest';

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }

  if (!window.ResizeObserver) {
    window.ResizeObserver = class ResizeObserver {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    };
  }

  if (typeof HTMLDialogElement !== 'undefined') {
    HTMLDialogElement.prototype.showModal =
      HTMLDialogElement.prototype.showModal ||
      function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    HTMLDialogElement.prototype.close =
      HTMLDialogElement.prototype.close ||
      function (this: HTMLDialogElement) {
        this.removeAttribute('open');
      };
  }

  // Provide Proxy-backed 2D canvas mock for TradingView Lightweight Charts in jsdom (survives vi.restoreAllMocks)
  if (typeof HTMLCanvasElement !== 'undefined') {
    const noop = () => {};
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
      const base: Record<string, unknown> = {
        canvas: this,
        font: '11px monospace',
        fillStyle: '#000',
        strokeStyle: '#000',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        globalAlpha: 1,
        textAlign: 'left',
        textBaseline: 'alphabetic',
        getLineDash: () => [],
        measureText: (text: string) => ({
          width: text.length * 7,
          actualBoundingBoxAscent: 9,
          actualBoundingBoxDescent: 3,
        }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        createPattern: () => null,
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      };

      return new Proxy(base, {
        get(target, prop: string | symbol) {
          if (prop in target) return target[prop as string];
          return noop;
        },
        set(target, prop: string | symbol, value: unknown) {
          target[prop as string] = value;
          return true;
        },
      });
    } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  }
}
